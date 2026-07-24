# 標準コンシューマ「キッチンシミュレータ」

| 項目       | 内容                                                                                            |
| ---------- | ----------------------------------------------------------------------------------------------- |
| 状態       | stable                                                                                          |
| 最終更新日 | 2026-07-21                                                                                      |
| 関連       | docs/specs/consumer-construct.md, docs/specs/events-push-path.md, docs/specs/order-sync-path.md |

## 目的

「注文は一瞬で終わる。でもその後にいろいろ起きる」体験の代表例。実際の厨房オペレータの代わりに、注文ステータスを `PLACED → ACCEPTED → COOKING → SERVED` へ自動で進め、`table/{tableId}` へ後追い配信して画面のステータス表示を更新させる。3点セットの標準コンシューマとしての参照実装。

## 仕様

### コンシューマ（`amplify/functions/kitchen-simulator/` + EventConsumer 1インスタンス）

- `OrderPlaced` を購読。3点セットコンストラクトの複製のみで追加し、既存バックエンドコードは改変しない（`amplify/backend.ts` への追記のみ）**[stable]**
- `OrderPlaced` 受信時、`PLACED → ACCEPTED` の遷移を即座に行う（待機なし）。以降 `ACCEPTED → COOKING`・`COOKING → SERVED` の遷移は、直前の遷移が完了するたびに自分自身のキューへ **30〜120秒のランダムな `DelaySeconds`** 付きでメッセージを再投入し、駆動する（調理時間の演出）**[stable]**
- 自己再投入メッセージの形は `{ kind: "transition", orderId, tableId, from, to }`。ハンドラは SQS レコードの body が EventBridge の `OrderPlaced` エンベロープか、この自己再投入メッセージかを `kind` フィールドの有無で判別する **[stable]**
- 状態遷移は **`ConditionExpression: #status = :from` の条件付き `UpdateItem`** で適用する。条件不成立（想定する直前ステータスでない = 既に処理済み、または重複配信）は `ConditionalCheckFailedException` として捕捉し、`stage: "transition_skipped"` で正常終了する（throw しない）。逆行・重複遷移の順序ガードを兼ねる **[stable]**
- `SERVED` は終端ステータス。`SERVED` への遷移完了後は次の自己再投入を行わない **[stable]**
- 遷移が成立するたびに `table/{tableId}` へ `{ type: "OrderStatusChanged", orderId, tableId, status }` を publish する（docs/specs/events-push-path.md）**[stable]**
- SQS 部分バッチ失敗に対応: レコードごとに try/catch し、失敗レコードのみ `batchItemFailures` に `itemIdentifier`（SQS の messageId）を積んで返す **[stable]**
- 構造化ログ（1行 JSON）: `stage` は `consumer_received`（レコード受信。`kind: "order_placed"` / `kind: "transition"` を含む）/ `transition_done`（遷移成立）/ `transition_skipped`（既に処理済みでスキップ）/ `events_pushed`（publish 完了）/ `transition_scheduled`（次遷移の自己再投入。`from` / `to` / `delaySeconds` を含む）/ `error`（失敗）。`correlationId` は `orderId` **[stable]**
- Lambda の `timeoutSeconds` は 30（`defineFunction` のデフォルト 3 秒では条件付き更新 + publish + 自己再投入の1遷移分の処理に不足するため延長。`amplify/functions/kitchen-simulator/resource.ts`）**[stable]**

## データ・イベント設計

- 購読イベント: `OrderPlaced`（source `order.api`、detail は `OrderPlacedDetail` を `amplify/functions/shared/types.ts` から import）
- publish 先: `table/{tableId}`。ペイロード型 `OrderStatusChangedPayload`（`amplify/functions/shared/types.ts`）
- SQS メッセージ body は ① EventBridge イベント全体の JSON（`OrderPlaced` 受信時）、② 自己再投入した `TransitionMessage`（`{ kind: "transition", orderId, tableId, from, to }`）のいずれか
- IAM: `dynamodb:UpdateItem`（Order テーブル）、`appsync:EventPublish`（`eventApi.grantPublish`）、`sqs:SendMessage`（自分自身のキューへの再投入。`kitchenSimulatorConsumer.queue.grantSendMessages`）
- キュー・DLQ（`maxReceiveCount: 3`）はコンストラクトが作るものをそのまま使う。物理名は明示固定しない

## 検証方法

1. **個別 E2E**: `placeOrder` 実行 → キッチンシミュレータのロググループを `correlationId`（= orderId）で filter し、`consumer_received（order_placed）→ transition_done（PLACED→ACCEPTED）→ events_pushed → transition_scheduled` を確認。以降 30〜120秒おきに `consumer_received（transition）→ transition_done → events_pushed → transition_scheduled`（`SERVED`到達時は `transition_scheduled` なし）が続くことを確認
2. **順序ガード**: 同一の `OrderPlaced` イベントを `put-events` で2回投入 → 2回目は `transition_skipped` になり、ステータスが多重に進まないことを DynamoDB で確認
3. **DLQ**: 不正な detail を合成投入するなどして例外を発生させる → リトライ3回消化後、DLQ から `receive-message` で該当メッセージを取得

## 決定記録

- 調理進行の駆動方式は「自分自身のキューへ `DelaySeconds` 付きで再投入」を採用。Step Functions やスケジューラ（EventBridge Scheduler）の導入は、3点セットの型（EventBridge → SQS → Lambda）だけで完結させられる本件には過剰なため見送り
- 状態遷移の重複防止は `ConditionExpression`（期待する直前ステータスの一致）を採用。処理済みイベントを記録する冪等性台帳テーブルの追加は、Order 自体のステータスが状態そのものであり別テーブルを持つ必要がないため見送り
- `PLACED → ACCEPTED` のみ待機なしで即時遷移させる。「受付」は人間の受理を模した最初の反応であり、他の遷移（調理・提供）と同じ待機を挟むと初動の体感が遅く感じられるため

## 未決事項

- なし
