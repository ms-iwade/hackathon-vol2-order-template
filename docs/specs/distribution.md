# 配布準備（シード・セットアップ手順・DLQ 運用）

| 項目       | 内容                                                                                              |
| ---------- | ------------------------------------------------------------------------------------------------- |
| 状態       | stable                                                                                            |
| 最終更新日 | 2026-07-21                                                                                        |
| 関連       | README（セットアップ・DLQ 運用）, docs/specs/order-sync-path.md, docs/specs/consumer-construct.md |

## 目的

「Use this template で作成した直後に sandbox 起動だけで動く」状態にする。参加チームのセットアップを sandbox 起動 + シード投入だけに抑える。

## 仕様

### シードスクリプト（`amplify/seed/seed.ts`）

- `@aws-amplify/seed` を導入し `npm run seed`（`.env.local` の `AWS_PROFILE` を読む。`npm run sandbox` と同方式）で投入する（公式の Sandbox Seed 機能）**[stable]**
- Product マスタに商品4件（ラーメン 900円・餃子 500円・唐揚げ 600円・ビール 600円）を id 固定（`product-ramen` 等）で投入する。`get` → 無ければ `create` の冪等投入（`ensureProduct`）**[stable]**
- 唐揚げには `options: { spicy: true }` を設定し、`options`（`a.json()` の自由属性フィールド）の使用例を兼ねる **[stable]**
- シードユーザー（`seed-user@example.com`）を作成・サインインし、**`placeOrder` ミューテーション経由**でテーブル `table-1` へ初期注文1件（ラーメン×1・餃子×2）を投入する。直接 PutItem ではなく入口 API を通すことで、シード自体が「注文投稿 → イベント → コンシューマ」の背骨の動作確認を兼ねる **[stable]**
- 冪等: 既存ユーザーならサインインにフォールバック。Product は id 固定 + get-then-create で重複投入しない。Order は毎回追加投入（シードは初回実行が前提。重複投入の実害なし）**[stable]**

### README（配布用ドキュメント）

- 「セットアップ」節: 前提（Node 18+、AWS 認証情報、CDK ブートストラップ済みアカウント）と手順（install → sandbox → seed → dev）を明記 **[stable]**

## 検証方法

1. `npm run seed` 実行 → 実行ログと DynamoDB のレコードを確認（watch モードと併走不可なら watch を一時停止して実行）

## 決定記録

- シードは `placeOrder` 経由を採用。DynamoDB 直接 PutItem 案は、イベントが発行されず「シード = 背骨の動作確認」にならないため見送り
- DLQ 再処理は SQS 標準の redrive（start-message-move-task）を採用。専用スクリプト同梱案は、AWS CLI 1コマンドで足りるため見送り
- `@aws-amplify/seed` は aws-amplify 6.14.4 を固定依存しており、ルートの 6.18 と二重インスタンス化して `Auth UserPool not configured` で失敗した。package.json の `overrides` で seed 配下の aws-amplify をルートと同一バージョンに強制して解消（`"overrides": { "@aws-amplify/seed": { "aws-amplify": "$aws-amplify" } }`）

## 未決事項

- なし
