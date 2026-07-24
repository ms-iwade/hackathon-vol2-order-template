# 注文投稿の同期パス（placeOrder）

| 項目       | 内容                                                                                                                          |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 状態       | stable                                                                                                                        |
| 最終更新日 | 2026-07-21                                                                                                                    |
| 関連       | docs/specs/consumer-construct.md, docs/specs/events-push-path.md, docs/specs/distribution.md, docs/specs/kitchen-simulator.md |

## 目的

テンプレの入口 API。「検証 → DynamoDB 保存 → outbox でイベント発行 → 即レスポンス」の同期パス（README のアーキテクチャ章）の起点であり、3点セット・AppSync Events が乗る背骨。

## 仕様

- ミューテーション `placeOrder(tableId, items)` は検証 → DynamoDB 保存のみ行い即レスポンスする。重い処理を載せない。`OrderPlaced` の発行はハンドラではなく Order テーブルの outbox（DynamoDB Streams → EventBridge Pipes、`eventName: INSERT` のみ filter）が行う（dual-write 排除）**[stable]**
- 入力検証: `tableId` は trim 後に非空、`items` は非空の JSON 配列（文字列 / 配列どちらで渡っても両対応でパース）。違反時はエラーを返し保存・発行しない。要素の形（商品ID・数量の型など）は縛らない緩い検証 **[stable]**
- 認可はデフォルト認可モードを `userPool` に変更し、Order モデル・`placeOrder` とも `allow.authenticated()` とする **[stable]**
- Order モデルの自動生成 CRUD は制限しない。`placeOrder` は「イベント発行込みの標準入口」として提供するだけで、参加者が自動生成ミューテーションを直接使う拡張を妨げない **[stable]**
- EventBridge カスタムバスにはキャッチオールルール → CloudWatch Logs を常設する。参加者が自作コンシューマ追加時に「イベントがバスに届いたか」を確認できる恒久のデバッグ装置 **[stable]**
- ハンドラ Lambda は `stage`（`received` / `saved` / `error`）と `correlationId`（= orderId、入口で発番。全コンシューマへ伝搬）を 1行 JSON の構造化ログで出す。イベント発行の確認はキャッチオールログで行う **[stable]**

## データ・イベント設計

**Product モデル**（`amplify/data/resource.ts`）:

- 商品のマスタ。`name: string`（required）/ `price: integer`（required）/ `options: a.json()`（optional）のコア3項目 + 緩い options。seed が投入する（docs/specs/distribution.md）
- マスタデータのためフィルタなし `list()` での全件取得を許可
- `placeOrder` は Product の存在を**検証しない**（入口 API にマスタ参照の結合を持ち込まない。存在しない productId は無害で、検証・在庫連動・メニュー編集 UX は参加者の拡張余地）

**Order モデル**（`amplify/data/resource.ts`）:

- `tableId: string`（required）/ `items: a.json()`（required）/ `status: string`（required）/ `placedAt: a.datetime()`。`placedAt` は暗黙の `createdAt` が sortKey に指定できないため明示定義。`createdAt` / `updatedAt` はモデル自動付与
- secondary index: `index('tableId').sortKeys(['placedAt']).queryField('ordersByTable')`
- 実 GSI 名は `ordersByTableIdAndPlacedAt`。Amplify は `queryField` 名をそのまま GSI 名にせず `{モデル名 camelCase 複数形}By{PK}And{SK}` で自動命名するため、Lambda から Query する際の `IndexName` はこちらを使う
- `status` は入口保存時に `PLACED` 固定。`ACCEPTED → COOKING → SERVED` への遷移はキッチンシミュレータが条件付き書き込みで担う（docs/specs/kitchen-simulator.md）

**OrderPlaced イベント**:

- `detail-type: 'OrderPlaced'`、detail: `{ orderId, tableId, items, status, placedAt }`
- detail の型 `OrderPlacedDetail` は `amplify/functions/shared/types.ts` に定義し、全コンシューマが import する
- **発行元は Order テーブルの outbox**: モデルテーブルの stream（Amplify がデフォルトで有効化、NEW_AND_OLD_IMAGES）を EventBridge Pipes がポーリングし、`eventName: INSERT` のみ通す filter と input transformer（NewImage → 上記 detail 形。文字列変数は Pipes が自動クォート）でカスタムバスへ発行する。detail-type / source は Pipe 側で固定。直接 PutItem・自動生成 `create()` による作成も同様にイベント化される
- カスタムバスは `amplify/backend.ts` に CDK で追加。物理名は明示固定しない（sandbox のスタック分離に委ねる）。入口 Lambda はバスへアクセスしない
- イベント `source` は `order.api`（`amplify/functions/shared/types.ts` の `ORDER_EVENT_SOURCE` で定義）

**配置**:

- ハンドラ Lambda: `amplify/functions/place-order/`（`handler.ts` + `resource.ts`）。カスタムミューテーションのハンドラが data のテーブルへアクセスするため `resourceGroupName: "data"` で data スタックに同居させ、events スタックとの循環依存を防ぐ
- Amplify クライアント生成: `src/lib/amplify.ts` で1回だけ生成し全体で import する

**実装注意**:

- ハンドラ Lambda は model テーブルへ直接 PutItem するため、`id` / `createdAt` / `updatedAt` / `__typename` を自前でセットする（自動生成クエリとの整合のため）。`items`（`a.json()`）は DynamoDB 上は文字列（S）で保持するため `JSON.stringify` して保存する。outbox の inputTemplate（backend.ts）と型が整合している必要がある
- テーブル書き込み権限・環境変数は `amplify/backend.ts` で付与する。`PutEvents` 権限は入口 Lambda には不要（発行は outbox の Pipe ロールが持つ）

## 検証方法

1. ハーネス（または aws-api MCP でのミューテーション実行）で注文投稿 → DynamoDB のレコードを aws-api MCP で確認
2. キャッチオールルールのロググループで `OrderPlaced` の到達を確認
3. `aws logs filter-log-events --filter-pattern '{ $.correlationId = "..." }'` で `received → saved` の stage を追跡（イベント到達は手順2のキャッチオールログで確認）

## 決定記録

- 認証は最初から userPool + Authenticator（`@aws-amplify/ui-react`）。フロントは素の CSS のみだが、Authenticator は認証の機能コンポーネントとして例外的に使用可（.claude/rules/architecture.md）
- イベント発行は dual-write（ハンドラ内 PutItem + PutEvents。片方だけ成功する不整合あり）ではなく transactional outbox（DynamoDB Streams → EventBridge Pipes）を採用。副作用として直接 PutItem・自動生成 `create()` を含む**全 INSERT がイベント化される**。拡張時の注意: `placeOrder` は data スタック同居のため、events スタックとの間で循環依存を作らない配線になっている
- `placeOrder` は Product マスタの存在を検証しない。メニュー構成・在庫連動・注文内容の厳密なバリデーションは参加者の拡張領域として残す（テンプレは骨格 + 最低限の動作確認にとどめる）

## 未決事項

- なし
