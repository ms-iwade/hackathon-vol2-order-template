# 3点セットコンストラクト（EventConsumer）+ キッチンシミュレータ

| 項目       | 内容                                                                                           |
| ---------- | ---------------------------------------------------------------------------------------------- |
| 状態       | stable                                                                                         |
| 最終更新日 | 2026-07-21                                                                                     |
| 関連       | docs/specs/order-sync-path.md, docs/specs/events-push-path.md, docs/specs/kitchen-simulator.md |

## 目的

「EventBridge ルール + SQS（DLQ付き）+ コンシューマ Lambda = 機能1個」（README「拡張のしかた」）を
CDK コンストラクトとして定型化し、参加者が既存コードに触れずコンシューマを横に足せるようにする。
キッチンシミュレータが標準コンシューマの参照実装として型を一巡させる（失敗系 = DLQ・部分バッチ失敗を含む）。

## 仕様

### EventConsumer コンストラクト（`amplify/custom/event-consumer/resource.ts`）

- コンストラクタ props は `eventBus`（IEventBus）、`detailTypes`（string[]、購読するイベントの detail-type）、`handler`（IFunction、defineFunction で定義したコンシューマ Lambda）の3つのみ。それ以外の柔軟性（バッチサイズ等の設定）は持たせない **[stable]**
- コンストラクトが作るもの: ① カスタムバス上の Rule（`detail-type` でフィルタ）→ ② SQS 標準キュー（ターゲット）+ DLQ（`maxReceiveCount: 3`）→ ③ `SqsEventSource`（`reportBatchItemFailures: true`）で handler に接続 **[stable]**
- キューの `visibilityTimeout` は 30 秒（defineFunction デフォルトタイムアウト 3 秒に対し十分な余裕。キッチンシミュレータはタイムアウトを 30 秒に延長しているため、コンシューマごとに defineFunction 側で調整する余地がある）**[stable]**
- コンシューマ追加の手順 = ① `amplify/functions/<name>/`（handler.ts + resource.ts）を新規作成、② `amplify/backend.ts` に defineBackend への登録と `new EventConsumer(...)` 1インスタンスを**追記**する、の2つだけ。既存行の変更・既存コンシューマの改造は不要 **[stable]**

### キッチンシミュレータ（`amplify/functions/kitchen-simulator/`、参照実装）

- `OrderPlaced` を購読し、注文ステータスを `PLACED → ACCEPTED → COOKING → SERVED` の順に遷移させる標準コンシューマの参照実装（詳細は docs/specs/kitchen-simulator.md）**[stable]**
- SQS 部分バッチ失敗に対応: レコードごとに try/catch し、失敗レコードのみ `batchItemFailures` に `itemIdentifier`（SQS の messageId）を積んで返す **[stable]**
- 構造化ログ（1行 JSON）: `stage` は `consumer_received`（レコード受信）/ `transition_done`（遷移完了）/ `transition_skipped`（既に処理済みのスキップ）/ `events_pushed`（publish 完了）/ `transition_scheduled`（次遷移の自己再投入）/ `error`（失敗）、`correlationId` は `orderId` **[stable]**
- コンストラクトが作るキューを「イベント受信」だけでなく「遷移ごとの待機を挟んだ自己再投入」にも使う拡張例。`kitchenSimulatorConsumer.queue`（コンストラクトが公開する `queue` プロパティ）に対する `grantSendMessages` を backend.ts で追加付与している **[stable]**

## データ・イベント設計

- 購読イベント: `OrderPlaced`（source `order.api`、detail は `OrderPlacedDetail` を `amplify/functions/shared/types.ts` から import）
- SQS メッセージ body は EventBridge イベント全体の JSON、または自己再投入した遷移指示メッセージ（`{ kind: "transition", orderId, tableId, from, to }`）のいずれか。ハンドラは body の形（`kind` フィールドの有無）で判別する
- キュー・DLQ の物理名は明示固定しない（sandbox のスタック分離に委ねる）

## 検証方法

1. `placeOrder` 実行 → キッチンシミュレータのロググループを `correlationId`（= orderId）で filter し、`consumer_received → transition_done → events_pushed → transition_scheduled` の遷移を確認（`SERVED` までは複数回の待機を挟む）
2. DLQ 到達: 不正な detail を合成投入するなどして例外を発生させる → リトライ3回消化後、DLQ から `receive-message` で該当メッセージを取得
3. 部分バッチ失敗: event source mapping を一時停止 → 成功系 + 失敗系を1回の配送で投入 → 再有効化して1バッチ配送 → ログで失敗分のみ再試行を確認（または合成 SQS イベントで `lambda invoke` し `batchItemFailures` を直接確認）
4. 「横に足せる」: 3点セットを複製した自作コンシューマ（例: 会計・通知）追加の diff が新規ファイル + backend.ts への追記のみに収まることを確認

## 決定記録

- コンストラクト props は3つ（bus / detailTypes / handler）に絞る。バッチサイズ・リトライ回数の設定可能化は要求されるまで持たせない（必要になったチームがコンストラクトを直接拡張すればよい）
- 参照実装は最小のエコーサンプルではなくキッチンシミュレータ（自己再投入による状態遷移）を採用。注文ドメインでは「投稿後にしばらくして何かが起きる」体験の主役が調理進捗であり、テンプレの標準コンシューマを1つに絞ってその実例を厚くする方が「骨格 + 最低限の動作確認」に合う

## 未決事項

- なし
