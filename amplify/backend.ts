import { defineBackend } from "@aws-amplify/backend";
import { RemovalPolicy, Stack } from "aws-cdk-lib";
import { AppSyncAuthorizationType, EventApi } from "aws-cdk-lib/aws-appsync";
import { EventBus, Rule } from "aws-cdk-lib/aws-events";
import { CloudWatchLogGroup } from "aws-cdk-lib/aws-events-targets";
import { PolicyStatement, Role, ServicePrincipal } from "aws-cdk-lib/aws-iam";
import { LogGroup, RetentionDays } from "aws-cdk-lib/aws-logs";
import { CfnPipe } from "aws-cdk-lib/aws-pipes";
import { auth } from "./auth/resource";
import { EventConsumer } from "./custom/event-consumer/resource";
import { data } from "./data/resource";
import { kitchenSimulator } from "./functions/kitchen-simulator/resource";
import { placeOrder } from "./functions/place-order/resource";
import { ORDER_EVENT_SOURCE, ORDER_PLACED_DETAIL_TYPE } from "./functions/shared/types";

const backend = defineBackend({
  auth,
  data,
  placeOrder,
  kitchenSimulator,
});

// ドメインイベント用のEventBridgeカスタムバス。
// キャッチオールルール → CloudWatch Logs は「イベントがバスに届いたか」を
// 確認するための常設デバッグ装置（docs/specs/order-sync-path.md）
const eventsStack = backend.createStack("events");

const eventBus = new EventBus(eventsStack, "DomainEventBus");

const catchAllLogGroup = new LogGroup(eventsStack, "DomainEventCatchAllLogs", {
  retention: RetentionDays.ONE_WEEK,
  removalPolicy: RemovalPolicy.DESTROY,
});

new Rule(eventsStack, "CatchAllRule", {
  eventBus,
  eventPattern: { account: [Stack.of(eventsStack).account] },
  targets: [new CloudWatchLogGroup(catchAllLogGroup)],
});

const orderTable = backend.data.resources.tables["Order"];
const placeOrderLambda = backend.placeOrder.resources.lambda;

// 入口 Lambda は保存のみ（EVENT_BUS_NAME / events:PutEvents は持たせない）。
// data スタック同居の placeOrder から events スタックへの参照を消すことで、
// 下の outbox（events → data の stream 参照）と循環依存にならない
backend.placeOrder.addEnvironment("ORDER_TABLE_NAME", orderTable.tableName);

placeOrderLambda.addToRolePolicy(
  new PolicyStatement({
    actions: ["dynamodb:PutItem"],
    resources: [orderTable.tableArn],
  }),
);

// transactional outbox: Order テーブルの INSERT を DynamoDB Streams → EventBridge Pipes で
// OrderPlaced としてバスへ発行する（dual-write 排除。docs/specs/order-sync-path.md）。
// 直接 PutItem・自動生成 create() による作成も同じ背骨に乗る
const outboxPipeRole = new Role(eventsStack, "OrderOutboxPipeRole", {
  assumedBy: new ServicePrincipal("pipes.amazonaws.com"),
});
orderTable.grantStreamRead(outboxPipeRole);
eventBus.grantPutEventsTo(outboxPipeRole);

const outboxPipe = new CfnPipe(eventsStack, "OrderOutboxPipe", {
  roleArn: outboxPipeRole.roleArn,
  // Amplify のモデルテーブルはデフォルトで stream 有効（NEW_AND_OLD_IMAGES）
  source: orderTable.tableStreamArn!,
  sourceParameters: {
    dynamoDbStreamParameters: {
      startingPosition: "LATEST",
      batchSize: 1,
      maximumRetryAttempts: 3,
    },
    // INSERT のみ通す（ステータス更新等の UpdateItem = MODIFY や削除を再発火させない）
    filterCriteria: { filters: [{ pattern: JSON.stringify({ eventName: ["INSERT"] }) }] },
  },
  target: eventBus.eventBusArn,
  targetParameters: {
    eventBridgeEventBusParameters: {
      detailType: ORDER_PLACED_DETAIL_TYPE,
      source: ORDER_EVENT_SOURCE,
    },
    // 文字列変数は引用符なしで書く（Pipes が自動クォートして valid JSON を保証する）。
    // items は a.json() なので DynamoDB 上は文字列（S）で保持される
    inputTemplate: `{
      "orderId": <$.dynamodb.NewImage.id.S>,
      "tableId": <$.dynamodb.NewImage.tableId.S>,
      "items": <$.dynamodb.NewImage.items.S>,
      "status": <$.dynamodb.NewImage.status.S>,
      "placedAt": <$.dynamodb.NewImage.placedAt.S>
    }`,
  },
});
// Role のインラインポリシー反映前に Pipe が作られて権限検証で落ちるのを防ぐ
outboxPipe.node.addDependency(outboxPipeRole);

// AppSync Events: コンシューマの加工結果をフロントへ push する差分通知パイプ
// （docs/specs/events-push-path.md）。デモ用にログイン不要としたため、認証は IAM のみ。
// フロント（Cognito Identity Pool のゲスト＝未認証 IAM）もバックエンド publish も同じ IAM で通す。
const iamProvider = { authorizationType: AppSyncAuthorizationType.IAM };

const eventApi = new EventApi(eventsStack, "DomainEventApi", {
  apiName: "domain-events",
  authorizationConfig: {
    authProviders: [iamProvider],
    connectionAuthModeTypes: [AppSyncAuthorizationType.IAM],
    defaultPublishAuthModeTypes: [AppSyncAuthorizationType.IAM],
    defaultSubscribeAuthModeTypes: [AppSyncAuthorizationType.IAM],
  },
});

// table/{tableId}: テーブル単位の共有チャンネル。ゲスト全員が購読・クライアント直接 publish 可。
// 注文ステータス更新の push と、クライアント間のカート同期等に使う
eventApi.addChannelNamespace("table", {
  authorizationConfig: {
    publishAuthModeTypes: [AppSyncAuthorizationType.IAM],
    subscribeAuthModeTypes: [AppSyncAuthorizationType.IAM],
  },
});

// ゲスト（未認証 IAM ロール）にフロントからの接続・購読・publish を許可する。
// これがないと匿名クライアントは Event API に繋げない。
//
// eventApi.grantXxx() はロール（auth スタック）に events スタックの ARN を参照する
// ポリシーを付けるため auth→events の依存が生まれ、data→auth→events→data の循環になる。
// これを避けるため、events を参照しないワイルドカード ARN（apis/*）で auth スタック内に
// 直接ポリシーを付与する（デモ用途につきスコープはこの広さで十分）。
const guestRole = backend.auth.resources.unauthenticatedUserIamRole;
const appsyncApisArn = Stack.of(guestRole).formatArn({
  service: "appsync",
  resource: "apis",
  resourceName: "*",
});
guestRole.addToPrincipalPolicy(
  new PolicyStatement({
    actions: ["appsync:EventConnect", "appsync:EventPublish", "appsync:EventSubscribe"],
    resources: [appsyncApisArn],
  }),
);

backend.addOutput({
  custom: {
    events: {
      url: `https://${eventApi.httpDns}/event`,
      aws_region: Stack.of(eventsStack).region,
      default_authorization_type: "AWS_IAM",
    },
  },
});

// キッチンシミュレータコンシューマ: 3点セットの複製 + Order テーブル更新権限
backend.kitchenSimulator.addEnvironment("ORDER_TABLE_NAME", orderTable.tableName);
backend.kitchenSimulator.addEnvironment("EVENT_API_HTTP_ENDPOINT", eventApi.httpDns);
eventApi.grantPublish(backend.kitchenSimulator.resources.lambda);
backend.kitchenSimulator.resources.lambda.addToRolePolicy(
  new PolicyStatement({ actions: ["dynamodb:UpdateItem"], resources: [orderTable.tableArn] }),
);
const kitchenSimulatorConsumer = new EventConsumer(eventsStack, "KitchenSimulatorConsumer", {
  eventBus,
  detailTypes: [ORDER_PLACED_DETAIL_TYPE],
  handler: backend.kitchenSimulator.resources.lambda,
});
// ACCEPTED→COOKING→SERVED の遷移は調理時間ぶん待ってから自分自身のキューへ
// DelaySeconds 付きで再投入して駆動する（詳細はハンドラのコメント参照）
backend.kitchenSimulator.addEnvironment("QUEUE_URL", kitchenSimulatorConsumer.queue.queueUrl);
kitchenSimulatorConsumer.queue.grantSendMessages(backend.kitchenSimulator.resources.lambda);
