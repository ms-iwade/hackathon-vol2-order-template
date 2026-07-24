import { ConditionalCheckFailedException, DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { SendMessageCommand, SQSClient } from "@aws-sdk/client-sqs";
import type { EventBridgeEvent, SQSBatchResponse, SQSHandler } from "aws-lambda";
import { publishEvent } from "../shared/events-publish";
import {
  ORDER_PLACED_DETAIL_TYPE,
  ORDER_STATUS,
  type OrderPlacedDetail,
  type OrderStatus,
  type OrderStatusChangedPayload,
} from "../shared/types";

const TABLE_NAME = process.env.ORDER_TABLE_NAME!;
const QUEUE_URL = process.env.QUEUE_URL!;

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient());
const sqs = new SQSClient();

// 調理時間の表現: 遷移ごとに 30〜120秒（SQS DelaySeconds 上限15分に対し余裕あり）ランダムに待ってから
// 次の遷移を自分のキューへ再投入する
const MIN_DELAY_SECONDS = 30;
const MAX_DELAY_SECONDS = 120;

// PLACED → ACCEPTED → COOKING → SERVED（終端）
const NEXT_STATUS: Record<OrderStatus, OrderStatus | null> = {
  PLACED: ORDER_STATUS.ACCEPTED,
  ACCEPTED: ORDER_STATUS.COOKING,
  COOKING: ORDER_STATUS.SERVED,
  SERVED: null,
};

// 自己再投入する遷移指示メッセージ（EventBridge エンベロープと body の形で判別する）
interface TransitionMessage {
  kind: "transition";
  orderId: string;
  tableId: string;
  from: OrderStatus;
  to: OrderStatus;
}

function isTransitionMessage(body: unknown): body is TransitionMessage {
  return (
    typeof body === "object" && body !== null && (body as { kind?: unknown }).kind === "transition"
  );
}

function randomDelaySeconds(): number {
  return (
    Math.floor(Math.random() * (MAX_DELAY_SECONDS - MIN_DELAY_SECONDS + 1)) + MIN_DELAY_SECONDS
  );
}

// 期待する直前ステータスのときだけ遷移させる条件付き更新。
// 逆行・重複遷移（同じイベントの再配送等）は ConditionalCheckFailedException で弾かれる
async function tryTransition(
  orderId: string,
  from: OrderStatus,
  to: OrderStatus,
): Promise<boolean> {
  try {
    await ddb.send(
      new UpdateCommand({
        TableName: TABLE_NAME,
        Key: { id: orderId },
        UpdateExpression: "SET #status = :to, updatedAt = :now",
        ConditionExpression: "#status = :from",
        ExpressionAttributeNames: { "#status": "status" },
        ExpressionAttributeValues: {
          ":to": to,
          ":from": from,
          ":now": new Date().toISOString(),
        },
      }),
    );
    return true;
  } catch (e) {
    if (e instanceof ConditionalCheckFailedException) {
      return false;
    }
    throw e;
  }
}

async function scheduleNextTransition(
  orderId: string,
  tableId: string,
  from: OrderStatus,
): Promise<void> {
  const to = NEXT_STATUS[from];
  if (!to) return; // SERVED で終端。以降の再投入なし

  const delaySeconds = randomDelaySeconds();
  const message: TransitionMessage = { kind: "transition", orderId, tableId, from, to };
  await sqs.send(
    new SendMessageCommand({
      QueueUrl: QUEUE_URL,
      MessageBody: JSON.stringify(message),
      DelaySeconds: delaySeconds,
    }),
  );
  console.log(
    JSON.stringify({
      stage: "transition_scheduled",
      correlationId: orderId,
      from,
      to,
      delaySeconds,
    }),
  );
}

async function processTransition(
  orderId: string,
  tableId: string,
  from: OrderStatus,
  to: OrderStatus,
): Promise<void> {
  const applied = await tryTransition(orderId, from, to);
  if (!applied) {
    // 期待する直前ステータスでなかった＝既に処理済み。正常系のスキップとして扱い throw しない
    console.log(JSON.stringify({ stage: "transition_skipped", correlationId: orderId, from, to }));
    return;
  }
  console.log(JSON.stringify({ stage: "transition_done", correlationId: orderId, from, to }));

  const channel = `table/${tableId}`;
  const payload: OrderStatusChangedPayload = {
    type: "OrderStatusChanged",
    orderId,
    tableId,
    status: to,
  };
  await publishEvent(channel, payload);
  console.log(
    JSON.stringify({ stage: "events_pushed", correlationId: orderId, channel, status: to }),
  );

  await scheduleNextTransition(orderId, tableId, to);
}

export const handler: SQSHandler = async (sqsEvent) => {
  const batchItemFailures: SQSBatchResponse["batchItemFailures"] = [];

  for (const record of sqsEvent.Records) {
    let correlationId = record.messageId;
    try {
      const body: unknown = JSON.parse(record.body);

      if (isTransitionMessage(body)) {
        correlationId = body.orderId;
        console.log(
          JSON.stringify({
            stage: "consumer_received",
            correlationId,
            kind: "transition",
            from: body.from,
            to: body.to,
          }),
        );
        await processTransition(body.orderId, body.tableId, body.from, body.to);
        continue;
      }

      // それ以外は OrderPlaced の EventBridge エンベロープ
      const eventBridgeEvent = body as EventBridgeEvent<
        typeof ORDER_PLACED_DETAIL_TYPE,
        OrderPlacedDetail
      >;
      const detail = eventBridgeEvent.detail;
      correlationId = detail.orderId;
      console.log(
        JSON.stringify({
          stage: "consumer_received",
          correlationId,
          kind: "order_placed",
          tableId: detail.tableId,
        }),
      );
      await processTransition(
        detail.orderId,
        detail.tableId,
        ORDER_STATUS.PLACED,
        ORDER_STATUS.ACCEPTED,
      );
    } catch (e) {
      console.log(JSON.stringify({ stage: "error", correlationId, error: String(e) }));
      batchItemFailures.push({ itemIdentifier: record.messageId });
    }
  }

  return { batchItemFailures };
};
