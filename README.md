# 🍜 注文アプリ バックエンドテンプレート

ハッカソン用のバックエンドテンプレート。**「リソース作成 → イベント発行 → 非同期加工 → クライアントへプッシュ」**というイベント駆動の背骨が、テーブルオーダー（注文投稿）を起点に一巡動く状態で入っている。「注文は一瞬で終わる。でもその後にいろいろ起きる」— 受付・調理・提供という調理進捗が非同期で後追い更新される体験が標準装備されている。

```mermaid
flowchart TD
    FE["フロントエンド（各チームが作る）"] -- "カスタムミューテーション placeOrder（即レスポンス）" --> API["AWS AppSync GraphQL（defineData）+ ハンドラLambda"]
    API -- "同期保存" --> DDB[("Amazon DynamoDB（Order）")]
    DDB -- "DynamoDB Streams → EventBridge Pipes（outbox）で OrderPlaced 発行" --> EB["Amazon EventBridge（カスタムバス）"]
    EB -- "ルール" --> Q["SQS: キッチンシミュレータ"]
    Q --> L["Lambda: 調理進捗を自己駆動でシミュレート → 注文ステータス更新"]
    L -- "自己再投入（DelaySeconds）" --> Q
    L --> AE["AWS AppSync Events"]
    AE -- "WebSocket購読（table/{tableId}）" --> FE
```

参加チームはバックエンドをゼロから作る代わりに、フロントエンドと UX の作り込みに集中できる。バックエンドを拡張したくなったら、既存コードに触れず機能を「横に足せる」構造になっている（[拡張のしかた](#-拡張のしかた)）。

同梱のフロント（`src/App.tsx`）は動作確認用のテストハーネスで、各チームのフロント実装に差し替える想定。

# 🚀 セットアップ

## 前提

- リポジトリ直下に `.env.local` を作成し `AWS_PROFILE=<自分のAWSプロファイル名>` を書いておく（`npm run sandbox` / `npm run seed` がこれを読んで自動的に使う。`--profile` フラグの指定は不要）

## 手順

```bash
npm install
npm run sandbox         # 個人用クラウドサンドボックスを起動（初回は数分）。amplify_outputs.json が生成される
npm run seed            # 別ターミナルで初期データ投入（商品メニュー・シードユーザー・初期注文）
npm run dev             # フロント起動 → http://localhost:5173
```

サインアップ画面から任意のメールアドレスでユーザーを作成してログインする（sandbox の Cognito は確認コードがメール送信される。すぐ試すならシードユーザー seed-user@example.com / SeedUser#2026! でログイン可能）。

`package.json` の `name`（既定: `order-app-template`）は Amplify のスタック名にそのまま使われる。自分のアプリ名に変えると分かりやすいが、**sandbox 起動後に変えるとスタックが作り直しになる**ので、変えるなら最初に。

## 詰まったら

- **sandbox が認証エラーで起動しない**: SSO の期限切れが典型。`aws sso login --profile <プロファイル名>` を再実行。`.env.local` の `AWS_PROFILE` がそのプロファイル名と一致しているかも確認
- **確認コードのメールが届かない**: 迷惑メールフォルダを確認。急ぐならシードユーザーでログイン
- **注文ステータスが進まない**: 非同期処理はイベント経由なので数秒〜数分（調理時間のシミュレートで遷移ごとに30〜120秒）かかる。それでも出ない場合は下記のログ追跡で「どの段まで届いたか」を特定する
- **リトライ3回で処理失敗した注文**は各コンシューマの DLQ に落ちる（仕組みは [docs/specs/consumer-construct.md](docs/specs/consumer-construct.md)）

### 非同期処理がどこで止まったか調べる

全 Lambda は `stage`（処理段階）と `correlationId`（= orderId）付きの 1行 JSON ログを出す。①キャッチオールログでイベントがバスに届いたかを見て、②各コンシューマのログを correlationId で検索すると、パイプラインのどの段まで進んだか・どこで何のエラーが出たかが分かる:

```bash
# ① イベントがバスに届いたか（キャッチオールルールのロググループを探して検索）
aws logs describe-log-groups --log-group-name-pattern DomainEventCatchAllLogs --query "logGroups[].logGroupName"
aws logs filter-log-events --log-group-name <ロググループ> --start-time <ミリ秒epoch> --filter-pattern '"<orderId>"'

# ② コンシューマのログを correlationId で検索
#    ロググループ検索のパターンはハイフン抜き（placeorder / kitchensimulator）
aws logs describe-log-groups --log-group-name-pattern kitchensimulator --query "logGroups[].logGroupName"
aws logs filter-log-events --log-group-name <ロググループ> --start-time <ミリ秒epoch> --filter-pattern '"<orderId>"'
```

`--start-time` を付けないと古いログからのスキャンになり、マッチが無いように見えることがある。Git Bash から実行する場合は `MSYS_NO_PATHCONV=1` を設定する（`/aws/lambda/...` が Windows パスに変換されて壊れるため）。

# 🏗 アーキテクチャ

- **同期パス**: `placeOrder` ミューテーションのハンドラ Lambda は検証・DynamoDB 保存のみを行い即レスポンス（重い処理は載せない）。読み出し・一覧はモデルの自動生成クエリを使う
- **イベント発行**: ハンドラは自分でイベントを発行しない。保存事実（DynamoDB Streams）から EventBridge Pipes が `OrderPlaced` をカスタムバスへ発行する（transactional outbox）。DB 書き込みとイベント発行の「片方だけ成功」する不整合が構造的に起きず、直接 PutItem や自動生成 `create()` による作成も同じ背骨に乗る
- **非同期パス**: EventBridge のルールが SQS へファンアウトし、コンシューマ Lambda が加工して AppSync Events へ publish。フロントは `table/{tableId}` チャンネルを購読して画面を後追い更新する
- **設計原則「Events は揮発・真実は DB」**: AppSync Events は永続化されず、切断中のイベントは欠落する。イベントは差分通知にのみ使い、画面復帰・再接続時は DB から状態を再取得する

## バックエンド構成と Amplify の対応

| 構成要素                              | 実現方法                                         | 場所                             |
| ------------------------------------- | ------------------------------------------------ | -------------------------------- |
| 認証                                  | `defineAuth`（Cognito）                          | `amplify/auth/`                  |
| データ・入口 API                      | `defineData` のモデル + カスタムミューテーション | `amplify/data/resource.ts`       |
| Lambda                                | `defineFunction`                                 | `amplify/functions/`             |
| EventBridge バス・outbox・Event API   | CDK で追加                                       | `amplify/backend.ts`             |
| 3点セット（ルール + キュー + Lambda） | 自作 CDK コンストラクト                          | `amplify/custom/event-consumer/` |

`amplify/backend.ts` を読めば全リソースの配線が1ファイルで見える。詳細仕様は [docs/specs/](docs/specs/) に機能ごとにまとまっている。

# 🧩 拡張のしかた

**「EventBridge ルール + SQS（DLQ付き） + コンシューマ Lambda」の3点セット = 機能1個**。機能追加は既存コードに触れず、3点セットを横に足すだけ。1個めと N 個めで手数が変わらない。

1. `amplify/functions/<機能名>/` に `handler.ts` + `resource.ts` を新規作成（コピー元は `kitchen-simulator`。会計や通知など、`OrderPlaced` に反応する別の非同期処理も同じ型で足せる）
2. `amplify/backend.ts` に defineBackend への登録と `new EventConsumer({ eventBus, detailTypes, handler })` を**追記**

この2手順で「`OrderPlaced` に反応して何かする」機能（会計・通知・分析など）が増える。リトライ・DLQ・部分バッチ失敗は EventConsumer コンストラクトが処理する。

## 標準コンシューマ（参照実装）

| コンシューマ      | 内容                                                                                                                                                           | spec                                                    |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| kitchen-simulator | `OrderPlaced` を受けて注文ステータスを `PLACED → ACCEPTED → COOKING → SERVED` へ自動進行させ、`table/{tableId}` へ publish（3点セット + 自己再投入の参照実装） | [kitchen-simulator.md](docs/specs/kitchen-simulator.md) |

参照実装レベル（磨き込みはしていない）。

## ハマりどころ

- **GSI の実名**: Amplify は `queryField` 名をそのまま GSI 名にしない。実名は `{モデル名 camelCase 複数形}By{PK}And{SK}`（例: `ordersByTable` → `ordersByTableIdAndPlacedAt`）。Lambda の `QueryCommand` の `IndexName` には実名を使う
- **`a.json()` は文字列**: AWSJSON は文字列で送受信される。書き込みは `JSON.stringify`、読み出しは `JSON.parse` ガードが必要
- **errors は throw されない**: Amplify Data クライアントの GraphQL エラーは例外にならず戻り値の `errors` に入る。チェックしないと「成功したように見える黙示失敗」になる
- **購読は送信より前に張る**: AppSync Events は購読前に publish されたイベントをリプレイしない。「投稿してから結果イベントを待つ」フローでは購読を先に確立する
- **observeQuery の罠**: subscription の `items` は同一参照のまま更新されることがある。`setState([...items])` とコピーしないと再レンダーされない
- **コンシューマは重複配信前提**: SQS 標準キューは at-least-once。更新系は上書きで収束させるか、条件付き書き込みで重複を弾く（kitchen-simulator は条件付き `UpdateItem` で順序ガードする実例）
- **Lambda のログは 1行 JSON**: 全 Lambda が `stage` と `correlationId`（= orderId）を構造化ログで出す。パイプラインのどの段まで届いたかは CloudWatch Logs を correlationId で串刺しにして追う

# 📚 付録: 設計の背景・参考資料

**API 方式（ハイブリッド構成）**: 入口・永続化・CRUD 読み出しは `defineData`（カスタムミューテーション + モデル）に寄せ、非同期加工の結果配信は AppSync Events を使う。GraphQL サブスクリプションは「ミューテーションへの応答としてのみ発火する」制約があり、バックエンド発の push（調理進捗の更新）には向かないため。

**なぜ outbox か**: ハンドラから直接 PutEvents すると DB 書き込みとイベント発行の二重書き込みになり、片方だけ成功する不整合（保存済みなのにイベント消失）が起きうる。保存事実（CDC）からイベントを作ることでこれを構造的に排除する（[Transactional outbox pattern](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html)）。

**なぜ SQS を挟むか**: リトライ・DLQ・流量制御・部分バッチ失敗の扱いをキュー層に規格化して寄せられる。コンシューマを自作しても失敗の面倒はテンプレ側の型が見る。

主な参考資料:

- [AppSync Events](https://docs.aws.amazon.com/appsync/latest/eventapi/event-api-welcome.html) / [チャンネル名前空間と認可](https://docs.aws.amazon.com/appsync/latest/eventapi/channel-namespaces.html) / [クライアントからの publish](https://docs.aws.amazon.com/appsync/latest/eventapi/publish-websocket.html)
- [DynamoDB stream を EventBridge Pipes のソースにする](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-pipes-dynamodb.html) / [Pipes の input transformer](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-pipes-input-transformation.html)
- [SQS イベントソースのエラーハンドリング](https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-errorhandling.html)（`ReportBatchItemFailures`）
- [Amplify Gen 2 のカスタムリソース](https://docs.amplify.aws/react/build-a-backend/add-aws-services/custom-resources/) / [カスタムミューテーション](https://docs.amplify.aws/react/build-a-backend/data/custom-business-logic/) / [Sandbox Seed](https://docs.amplify.aws/nextjs/deploy-and-host/sandbox-environments/seed/)
