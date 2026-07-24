# AppSync Events プッシュパス（購読・後追い更新）

| 項目       | 内容                                                                                             |
| ---------- | ------------------------------------------------------------------------------------------------ |
| 状態       | stable                                                                                           |
| 最終更新日 | 2026-07-21                                                                                       |
| 関連       | docs/specs/consumer-construct.md, docs/specs/order-sync-path.md, docs/specs/kitchen-simulator.md |

## 目的

「リソース作成 → イベント発行 → 非同期加工 → クライアントへプッシュ → 画面の後追い更新」の型を完成させる（README 3章、テンプレの心臓部）。コンシューマ Lambda の加工結果を AppSync Events でフロントへ push し、フロントは購読で後追い更新する。

## 仕様

### Event API（`amplify/backend.ts` に CDK で追加）

- `EventApi`（aws-cdk-lib/aws-appsync の L2）を新設。認証プロバイダは Cognito User Pool + IAM の2つ **[stable]**
- 名前空間は `table`（共有チャンネル `table/{tableId}`）の1系統のみ **[stable]**: publish / subscribe とも User Pool + IAM。認証済みユーザーは誰でも購読でき、**クライアントからの直接 publish も可能**（入力中表示・カート同期の仕込み）
- フロント設定は `backend.addOutput({ custom: { events: { url, aws_region, default_authorization_type } } })` で `amplify_outputs.json` に出力する（Amplify 公式ガイドの構成）**[stable]**

### コンシューマからの publish（共通ヘルパー）

- `amplify/functions/shared/events-publish.ts` に SigV4 署名付き HTTP publish ヘルパー `publishEvent(channel, payload)` を置き、全コンシューマが import する（`POST https://{httpDns}/event`、IAM 認証）**[stable]**
- Lambda へは環境変数 `EVENT_API_HTTP_ENDPOINT` で HTTP DNS を渡し、`grantPublish` で IAM 権限を付与する（backend.ts）**[stable]**
- publish 成功時は `stage: "events_pushed"`（channel を要約に含む）の構造化ログを出す **[stable]**

### 標準コンシューマ（キッチンシミュレータ）からの publish

- キッチンシミュレータは注文ステータスが遷移するたびに `{ type: "OrderStatusChanged", orderId, tableId, status }` を `table/{tableId}` へ publish する（背骨 E2E の非同期加工を代表する参照実装。docs/specs/kitchen-simulator.md）**[stable]**
- 失敗系入力の挙動（throw → リトライ → DLQ）は他の標準コンシューマと同じ規約（consumer-construct.md）**[stable]**

### フロント（テストハーネス）

- 選択中のテーブルのチャンネル `table/{tableId}` を購読する（テーブルはテキスト入力で切替。初期値 `table-1`）。**購読は送信より前に張る**（Events は揮発性で、購読前に publish されたイベントはリプレイされない）。イベント受信時は①受信イベントをフィード表示に追記、②注文一覧を DB から再取得する（Events は差分通知、真実は DynamoDB）**[stable]**
- 接続状態（connected / disconnected）を表示し、「切断」「再接続」ボタンをハーネスに置く。再接続時は購読を張り直した後に DB 再取得し、切断中のイベント欠落を吸収する **[stable]**
- 購読は unmount 時・テーブル切替時に必ず unsubscribe する **[stable]**
- 検証ツール（クライアント直接 publish・任意チャンネルの購読テスト・異常系注文テストボタン）をハーネスに置く。直接 publish はバックエンド非経由のクライアント間通信（入力中表示・カート同期に応用可）、異常系ボタンは placeOrder の入力検証確認用 **[stable]**

## データ・イベント設計

- チャンネル: `/table/{tableId}`（テーブル単位の共有・差分通知。注文ステータス更新の push とクライアント間のカート同期等に使う）
- publish ペイロードは JSON（`type` フィールドで種別を判別。例: `OrderStatusChanged`）。イベントは揮発性で永続化しない
- Event API の物理名は明示固定しない（sandbox のスタック分離に委ねる）

## 検証方法

1. **背骨 E2E**: ログイン → 注文投稿 → `table/{tableId}` へのステータス変更イベントの後追い表示を確認
2. **クライアント直接 publish**: ブラウザAの「直接publish」→ ブラウザBの受信フィードに届く（バックエンド非経由）
3. **切断・復帰**: 切断ボタン → 切断中に別ブラウザから注文 → 再接続ボタン → DB 再取得で欠落分が画面に揃う

## クォータ・料金の目安（Event API、2026-07 時点の確認値）

- クライアント1接続あたりの publish レート 25/秒・1回のバッチ上限 5 イベント / 1.2MB（固定）。接続レート 2,000/秒・inbound 10,000/秒・購読 200/接続（引き上げ可）
- 料金は操作 $1.00/100万・接続 $0.08/100万分。ハッカソン規模（数十人）では全項目に桁違いの余裕があり実質無料レベル
- 出典: [AppSync endpoints and quotas](https://docs.aws.amazon.com/general/latest/gr/appsync.html) / [AppSync pricing](https://aws.amazon.com/appsync/pricing/)

## 決定記録

- フロントの後追い更新は「イベント受信 → DB 再取得」方式。イベントペイロードを直接一覧へ差し込む案は、欠落・順序入替えで DB との整合が壊れるため見送り
- 切断・再接続はハーネスの明示ボタンで提供（参加者向け「復帰動線のサンプル」を兼ねる）
- チャンネルは `room`（共有）/ `user`（個人）の2系統から `table`（共有）の1系統に統合。注文ドメインには個人宛通知に相当する要件がなく、`user` 名前空間・`onSubscribe` の認可ハンドラは持たない。個人チャンネルが必要になったら参加者が拡張する
- キッチンシミュレータが publish まで担当（publish 専用コンシューマを分ける案は骨格を不必要に太らせるため見送り）

## 未決事項

- なし
