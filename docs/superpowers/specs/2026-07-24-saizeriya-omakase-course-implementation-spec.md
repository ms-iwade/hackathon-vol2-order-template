# サイゼおまかせコース 実装仕様書

2026-07-24 / 対象ブランチ `worktree-saize-omakase-course`

設計（`2026-07-24-saizeriya-omakase-course-design.md`）とタスク分割計画（`docs/superpowers/plans/2026-07-24-saizeriya-omakase-course.md`）を、実装者が一枚で見渡せる形にまとめたもの。**何を・どこに・どんなインターフェースで**作るかの正。細かいステップは計画側を参照。

---

## 1. 全体像

**アプリの一言**: メニュー一覧もカートも出さない注文アプリ。1台の端末を回して各自の「食べられないもの」と予算を集め、Like/Nope のスワイプで予算内のコースを組み、1皿ずつ逐次発注して流れてくる。

**技術的な前提（別セッション b557cf1 で確定済み）**
- 認証は廃止。ゲスト（未認証 IAM = identityPool）でアクセスする。`Authenticator` は使わない
- `src/lib/amplify.ts` の `client` は `generateClient({ authMode: "identityPool" })`、Events は `iam` 認可で設定済み
- したがってフロントの各呼び出しは per-call の authMode 指定不要
- Product マスタはサイゼリヤ全97品。商品画像97枚が `public/images/products/{id}.jpg` に配置済み。`options.imageUrl` に配線済み

**触らないもの**: `amplify/backend.ts` / `data/resource.ts` / `auth/resource.ts` などバックエンド構成。**例外**は `amplify/seed/seed.ts`（各商品にアレルゲンを追加するのみ）。

---

## 2. フェーズと画面

状態機械は5フェーズ。1本道で、予算不足のときだけ swipe→budget に戻る。

```
setup ──→ budget ──→ swipe ──→ running ──→ done
(席作り)   (予算)     (Like/Nope) (逐次発注)   (完走)
                        │
                  予算不足なら budget へ差し戻し
```

| フェーズ | 画面 | 役割 |
|---|---|---|
| setup | `SeatSetup.tsx` | 端末を回して1人ずつ「ニックネーム・食べられないもの・今日は無し」を入力。入力後は画面を伏せる。人数は入力しない（登録数＝人数） |
| budget | `BudgetSetup.tsx` | 1人あたりの上限を入力。メイン最安×人数に届かないと「予算が足りません」 |
| swipe | `SwipeDeck.tsx` | カードを1枚ずつ提示。左右ドラッグ or ボタンで Like/Nope。全枠消化でコース確定 |
| running | `CourseProgress.tsx` | 1皿ずつ逐次発注し、ステータスを進行表に表示。操作なし（＝意図。会話の時間） |
| done | `Finished.tsx` | コース全体と合計金額。「最初から」で初期化 |

---

## 3. ファイル構成と責務

純関数（AWS/React 非依存、vitest でテスト）を先に固め、その上に UI を載せる。

### 純粋ロジック（テスト対象）

| ファイル | 責務 | 主なエクスポート |
|---|---|---|
| `src/domain/types.ts` | 共通型 | `Member` `MenuItem` `CommittedItem` `Part` `MoodExclusion` `NopeReason` |
| `src/menu/parts.ts` | カテゴリ→パート写像・優先度・候補外・重い系 | `categoryToPart` `PART_ORDER` `PART_MAX_SLOTS` `HEAVY_CATEGORIES` |
| `src/menu/catalog.ts` | options パース・Product→MenuItem・ロード | `parseOptions` `toMenuItem` `loadMenu` |
| `src/course/plan.ts` | 予算配分・予算不足判定 | `planBudget` / 型 `Pools` `BudgetPlan` |
| `src/course/pick.ts` | フィルタ・スコアリング・次の1枚 | `filterCandidates` `scoreItem` `pickNext` `emptyNopeTally` / 型 `PickContext` `NopeTally` |
| `src/course/reasons.ts` | 「なぜこれを出したか」一言生成 | `buildReason` / 型 `ReasonContext` |
| `src/session/reducer.ts` | フェーズ状態遷移 | `sessionReducer` `initialSession` / 型 `SessionState` `SessionAction` `Phase` |
| `src/session/storage.ts` | localStorage 保存・復元 | `saveSession` `loadSession` `clearSession` |

### UI・副作用（手で確認）

| ファイル | 責務 |
|---|---|
| `src/hooks/useSwipe.ts` | Pointer Events による横ドラッグ・スワイプ検出 |
| `src/orders/runner.ts` | 逐次発注 + ステータス購読フック `useCourseRunner` |
| `src/screens/*.tsx` | 5画面（上表） |
| `src/App.tsx` | フェーズルーティング（全面差し替え。`Authenticator` なし） |
| `src/app.css` | 画面共通スタイル（`App.css` を置き換え） |

---

## 4. ドメイン型（中核）

```ts
type Part = "MAIN" | "APPETIZER" | "SOUP_SALAD" | "DESSERT" | "BREAD";
type MoodExclusion = "spicy" | "heavy";   // 辛いの / 重いの
type NopeReason = "heavy" | "expensive" | "mood";

interface Member {
  id: string;
  name: string;
  allergens: string[];      // 例 ["小麦","えび"]
  moods: MoodExclusion[];
}

interface MenuItem {
  id: string;
  name: string;
  price: number;
  category: string;         // 例 "パスタ"
  part: Part;
  spicy: boolean;
  alcohol: boolean;
  allergens: string[];
  imageUrl?: string;
}

interface CommittedItem {
  item: MenuItem;
  part: Part;
  assigneeId?: string;      // MAIN のときだけ
}
```

---

## 5. パート分類

サイゼの17カテゴリを5パート＋候補外に写像する。

| パート | 対象カテゴリ | 枠 |
|---|---|---|
| MAIN | パスタ / ピザ / ドリア＆グラタン / ハンバーグ / チキン＆ステーキ | 人数分（個人別） |
| APPETIZER | 前菜 / おつまみ | 最大2 |
| SOUP_SALAD | サラダ / スープ | 最大1 |
| DESSERT | デザート | 最大2 |
| BREAD | 焼きたてパン | 最大1 |
| 候補外 | トッピング / 物販 / ライス / ドリンクバー / アルコール / ワイン | — |

- 優先度順 `PART_ORDER = [MAIN, APPETIZER, SOUP_SALAD, DESSERT, BREAD]`
- 重い系 `HEAVY_CATEGORIES = {ハンバーグ, チキン＆ステーキ, ドリア＆グラタン}`（「重いの」減点判定に使用。タグは持たずカテゴリで代用）

---

## 6. コース生成ロジック

### 6-1. 予算配分 `planBudget`

入力: `budget`（総予算＝1人あたり×人数）、`memberCount`、`pools`（アレルゲン除外済みのパート別候補）。
出力: `{ ok:true, slots }` または `{ ok:false, reason:"insufficient", required }`。

アルゴリズム（最低価格で見積もって何枠取れるか）:
1. MAIN プールが空 → 予算不足
2. `minMain = MAINの最低価格`。`budget < minMain × memberCount` なら予算不足（`required = minMain × memberCount`）
3. `slots.MAIN = memberCount`、`reserved = minMain × memberCount`
4. `[APPETIZER, SOUP_SALAD, DESSERT, BREAD]` の順に、各パートの最大枠数まで「残予算がそのパート最低価格以上なら1枠増やして予約」
5. `slots` を返す

**予算は上限であり使い切らない**。余ったら余ったまま終わる。

### 6-2. スワイプ中の再計算（予算内フィルタ）

あるカードを Like できる条件:
```
committedTotal + card.price + (この枠より後の枠の最低価格合計) <= budget
```
満たさないカードは提示しない。**どのような Like の並びでも合計は予算を超えない。**

### 6-3. カード選定 `pickNext`

現在の枠のプールに対して:

**フィルタ `filterCandidates`**（すべて満たすもののみ残す）
1. Like 済み・Nope 済みでない
2. 対象者のアレルゲンを含まない（MAIN=担当者、シェア=全員の和集合）
3. 「辛いの」除外が有効なら `spicy` を除外
4. 予算内（6-2 の不等式）

**スコアリング `scoreItem`**（降順に提示。Nope 理由はセッション全体で累積）

| 要因 | 加減点 |
|---|---|
| 「重いの」を無しにした人がいる & 重い系 | −15 |
| Nope理由「重い」1回につき & 重い系 | −10 |
| Nope理由「高い」1回につき | −(price ÷ 100) |
| Nope理由「気分じゃない」が出たカテゴリ 1回につき | −5 |
| 既に Like したカテゴリと同一 | −8（メイン4皿が全部パスタになるのを防ぐ） |

同点は価格昇順、さらに同点は id 昇順で安定化。

**候補が尽きたら**その枠を飛ばして次へ（アレルゲンで全滅しうる。例: 小麦NG→焼きたてパン全消え）。

### 6-4. 理由生成 `buildReason`

優先度順に一言を選ぶ純関数:
1. MAIN 担当者あり → 「◯◯さんの分。△△を選びました」
2. アレルゲン大量除外あり → 「小麦NGの◯◯さんがいるので、これを」
3. 残予算<600 → 「残り◯◯円。ここは抑えめに」
4. それ以外 → パートに応じた nudge

---

## 7. セッション状態と永続化

### reducer

```ts
type Phase = "setup" | "budget" | "swipe" | "running" | "done";
interface SessionState { phase; members: Member[]; perPersonBudget: number; course: CommittedItem[]; }
```

アクション: `ADD_MEMBER` / `FINISH_SEATING`（1人以上で budget へ）/ `SET_BUDGET`（swipe へ）/ `SET_COURSE`（running へ）/ `FINISH`（done へ）/ `RESET` / `HYDRATE`。

スワイプ中の一時状態（liked/noped/現在の枠）は `SwipeDeck` のローカルに置き、確定コースだけを reducer に渡す（reducer を小さく保つ）。

### 永続化 `storage.ts`

- `localStorage` キー `saize-omakase-session` に `SessionState` を JSON 保存
- タイミング: 状態が変わるたび（App の `useEffect`）
- 復元: 起動時に `loadSession()`。壊れた JSON は `null`
- テスト容易性のため `localStorage` を引数注入可能にする（既定は `globalThis.localStorage`、node では fake を注入）
- **復元範囲**: メンバー・予算・確定コース・フェーズ。スワイプの途中経過は永続化しない（復元時は swipe 冒頭から）

---

## 8. スワイプ操作

マッチングアプリの操作感。**ライブラリ非依存**、Pointer Events + CSS transform で自前実装。

- 中央に大きな商品写真のカード。上に料理名・価格、下に理由の一言
- **左右ドラッグ**: 指に追従して `translateX` + `rotate`。右に閾値超で LIKE、左で NOPE。閾値未満は中央へ戻す
- **下部ボタン**: ドラッグせずワンタップでも Like/Nope（中央に置いて全員で見る使い方向け）
- Nope 確定時は理由（重い/高い/気分じゃない）を1タップ
- 画像が読めないときは `onError` でカテゴリ色＋料理名のプレースホルダにフォールバック

`useSwipe(onDecide, threshold=120)` が `{ state:{dx,dragging}, handlers:{onPointerDown/Move/Up} }` を返す。

**注意**: React Hooks のルール上、`useState`/`useMemo`/`useSwipe` はコンポーネント冒頭に集約し、早期 return はフック呼び出しの後に置く。`onCourseReady`/`onInsufficient` の副作用は `useEffect` 内で呼ぶ。`plan` は union 型なので `plan.slots` 参照時は必ず `plan.ok` で絞り込む。

---

## 9. 逐次発注（running）

`useCourseRunner(course)` フックが担う。

```
table/table-1 を購読（先に張る。リプレイされないため順序が重要）
   ↓
1皿目を placeOrder ─→ orderId 取得
   ↓
OrderStatusChanged 受信 ─→ ordersByTable で再取得（真実は DB）
   ↓
該当皿が SERVED ─→ 次の皿を placeOrder
   ↓
全皿 SERVED ─→ 完走
```

- `tableId` は固定 `table-1`（1台前提。テーブル切替 UI なし）
- `placeOrder` の `items` は `[{ productId, quantity:1 }]` を JSON 文字列で送る（handler は形を検証しない）
- 発注済み index を ref で管理し重複発注を防ぐ
- 調理時間はバックエンドでランダム（各段30〜120秒）。フロントからは不明
- 返り値 `{ dishes: DishState[], allDone }`。`DishState.status` は `PENDING|PLACED|ACCEPTED|COOKING|SERVED|ERROR`

---

## 10. エラー処理

| 事象 | 対処 |
|---|---|
| `placeOrder` 失敗 | GraphQL エラーは throw されず `errors` に入る。明示チェックして進行表に ERROR 表示 |
| WebSocket 切断 | 再接続＋`ordersByTable` 再取得で欠落を吸収（Events は揮発・真実は DB） |
| `Order.items` パース | `a.json()` は文字列。二重 `JSON.parse` ガード |
| DLQ 落ち（3回失敗） | 進行表に「止まっています」表示。最小実装ではスキップ手動 |
| `Product.list` 失敗 | 起動不能→エラー画面＋再読み込み |
| 画像読み込み失敗 | `onError` でプレースホルダにフォールバック |
| 予算不足 | budget フェーズで検出し必要額を提示、先へ進めない |
| パート候補が全滅 | その枠を飛ばす |

---

## 11. seed アレルゲン追加

`amplify/seed/seed.ts` の `PRODUCTS` 各 `options` に `allergens: string[]` を追加（`category`/`imageUrl` 等は既存のまま、全97品）。対象アレルゲン: えび/かに/小麦/そば/卵/乳/落花生/いか/大豆/鶏肉/豚肉/牛肉/ごま。公式アレルゲン表を参照し、引けない品は推定で埋めてよい（画面に「参考値」の断り書きを出すため）。反映は `npm run seed`（宣言的同期のため再実行で反映）。

---

## 12. テスト方針

`course/` `menu/` `session/` の純関数のみ vitest（`npm test`）。UI とバックエンド連携は手で確認。

検証する分岐: 予算不足 / メインで使い切り / 余裕あり / アレルゲンでパート全滅 / Nope連打で枯渇 / 高額メインで後段枠が消える / 予算超過が起きない / 同一商品の二重提案なし / メインが全部同一カテゴリにならない。

---

## 13. 非スコープ

複数端末のリアルタイム同期 / AI連携 / バックエンド構成変更 / 会計・決済 / アルコール・ワインの提案 / 追加注文 / E2E テスト。

---

## 14. 既知の割り切り（実装者向け）

1. DLQ 落ちの手動スキップ UI は最小実装では省略（ERROR 表示まで）。詰まったら「最初から」で回避
2. スワイプ途中のリロード復元はメンバー・予算・確定コースのみ（途中経過は非永続）
3. エラー行の再試行ボタンは最小実装では省略
