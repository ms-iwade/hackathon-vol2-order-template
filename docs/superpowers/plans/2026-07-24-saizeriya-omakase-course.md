# サイゼおまかせコース Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** メニュー一覧とカートを持たず、端末を回して各自の食べられないもの・予算を集め、Like/Nope のスワイプで予算内のコースを組み、1皿ずつ逐次発注して流れてくる注文アプリのフロントを作る。

**Architecture:** コース生成ロジック（予算配分・カード選定・理由生成）を AWS にも React にも依存しない純関数として `src/course/` `src/menu/` に切り出し、vitest で検証する。UI は5つの画面（席作り・予算・スワイプ・進行・完走）に分け、フェーズ状態は `src/session/reducer.ts` の純粋 reducer が持ち、`localStorage` に永続化する。逐次発注と購読は `src/orders/runner.ts` のフックに閉じる。既存の `src/App.tsx`（501行のテストハーネス）は全面的に差し替える。バックエンド構成には触れず、例外として `amplify/seed/seed.ts` の Product にアレルゲンを追加する。

**Tech Stack:** React 19 + TypeScript + Vite / AWS Amplify Gen2 クライアント（`client.models` / `client.mutations` / `events`）/ vitest（新規追加）/ スワイプは Pointer Events + CSS transform で自前実装（ライブラリ非依存）。

---

## 参照する既存コード

実装前に必ず目を通すこと。

- `docs/superpowers/specs/2026-07-24-saizeriya-omakase-course-design.md` — 設計の正。本プランはこれを実装する
- `src/lib/amplify.ts` — 設定済みの `client` をここから import する（新規に generateClient しない）
- `amplify/functions/shared/types.ts` — `OrderStatus`（`PLACED|ACCEPTED|COOKING|SERVED`）と `OrderStatusChangedPayload` をここから import する
- `src/App.tsx:48-52` — `options`（`a.json()`）を二重 `JSON.parse` ガードで読む既存パターン。`catalog.ts` で踏襲する
- `src/App.tsx:141-188` — `events.connect('/table/{tableId}')` の購読・切断・再取得パターン。`runner.ts` で踏襲する
- `amplify/seed/seed.ts:29-166` — `PRODUCTS` 定義。カテゴリと `imageUrl` の配線を確認する

## ファイル構成

**新規作成（src）**

| ファイル | 責務 |
|---|---|
| `src/domain/types.ts` | 全モジュール共通の型（`Member` `MenuItem` `Part` など）。純粋、依存なし |
| `src/menu/parts.ts` | カテゴリ→パートの写像、パート優先度、候補外リスト、重い系カテゴリ。純関数 |
| `src/menu/catalog.ts` | `options` パース、`Product`→`MenuItem` 変換、`client.models.Product.list()` からのロード |
| `src/course/plan.ts` | 予算配分（どのパートに何枠取れるか / 予算不足判定）。純関数 |
| `src/course/pick.ts` | カードのフィルタ・スコアリング・次の1枚選定。純関数 |
| `src/course/reasons.ts` | 「なぜこれを出したか」の一言生成。純関数 |
| `src/session/reducer.ts` | フェーズ状態遷移（setup→budget→swipe→running→done）。純粋 reducer |
| `src/session/storage.ts` | `localStorage` への保存・復元 |
| `src/orders/runner.ts` | 逐次発注 + ステータス購読のフック |
| `src/hooks/useSwipe.ts` | Pointer Events によるドラッグ・スワイプ検出フック |
| `src/screens/SeatSetup.tsx` | フェーズ0: 端末を回す |
| `src/screens/BudgetSetup.tsx` | フェーズ1: 予算 |
| `src/screens/SwipeDeck.tsx` | フェーズ2: Like/Nope |
| `src/screens/CourseProgress.tsx` | フェーズ3: 進行表 |
| `src/screens/Finished.tsx` | フェーズ4: 完走 |
| `src/app.css` | 画面共通スタイル（App.css を置き換え） |

**修正**

| ファイル | 変更 |
|---|---|
| `src/App.tsx` | 全面差し替え。Authenticator + フェーズルーティングのみ |
| `vite.config.ts` | vitest の `test` 設定を追加 |
| `package.json` | `test` スクリプトと vitest を devDependency に追加 |
| `amplify/seed/seed.ts` | `PRODUCTS` の各 `options` に `allergens` を追加 |

**削除**: `src/App.css`（`src/app.css` に置き換え。main.tsx の import は App.tsx 内 import へ移す）

---

## Task 1: ツール整備（vitest 導入）

**Files:**
- Modify: `package.json`
- Modify: `vite.config.ts`
- Test: `src/smoke.test.ts`（作成 → 動作確認後に削除）

- [ ] **Step 1: vitest を devDependency に追加**

Run:
```bash
npm install -D vitest@^3.2.4
```
Expected: `package.json` の devDependencies に vitest が入る。

- [ ] **Step 2: test スクリプトを追加**

`package.json` の `scripts` に1行追加する（`lint` の下）。

```json
  "scripts": {
    "sandbox": "dotenv -e .env.local -- npx ampx sandbox",
    "seed": "dotenv -e .env.local -- npx ampx sandbox seed",
    "dev": "vite",
    "build": "tsc -b && vite build",
    "lint": "oxlint",
    "test": "vitest run",
    "format": "oxfmt",
    "preview": "vite preview"
  },
```

- [ ] **Step 3: vitest 設定を vite.config.ts に追加**

`vite.config.ts` を次の内容に置き換える。

```ts
/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
```

- [ ] **Step 4: スモークテストを書いて配線を確認**

Create `src/smoke.test.ts`:

```ts
import { expect, test } from "vitest";

test("vitest runs", () => {
  expect(1 + 1).toBe(2);
});
```

- [ ] **Step 5: テスト実行**

Run: `npm test`
Expected: PASS（1 passed）。

- [ ] **Step 6: スモークテストを削除してコミット**

```bash
rm src/smoke.test.ts
git add package.json package-lock.json vite.config.ts
git commit -m "chore: vitest を追加"
```

---

## Task 2: 共通ドメイン型

**Files:**
- Create: `src/domain/types.ts`

型定義のみ。テストは無し（後続タスクが使用時に型検査で守られる）。

- [ ] **Step 1: 型を定義**

Create `src/domain/types.ts`:

```ts
// コース生成ロジック全体で共有する型。AWS にも React にも依存しない。

// コースの構成単位。優先度順は menu/parts.ts の PART_ORDER が持つ。
export type Part = "MAIN" | "APPETIZER" | "SOUP_SALAD" | "DESSERT" | "BREAD";

// 「今日は無しにするもの」。spicy = 辛いの、heavy = 重いの。
export type MoodExclusion = "spicy" | "heavy";

// Nope の理由。
export type NopeReason = "heavy" | "expensive" | "mood";

// フェーズ0で登録される1人。
export interface Member {
  id: string;
  name: string;
  allergens: string[]; // 例: ["小麦", "えび"]
  moods: MoodExclusion[];
}

// パート分類済みのメニュー1品。候補外の商品はそもそも MenuItem にしない。
export interface MenuItem {
  id: string;
  name: string;
  price: number;
  category: string; // 例: "パスタ"
  part: Part;
  spicy: boolean;
  alcohol: boolean;
  allergens: string[];
  imageUrl?: string;
}

// Like で確定した1品。
export interface CommittedItem {
  item: MenuItem;
  part: Part;
  assigneeId?: string; // MAIN のときだけセット
}
```

- [ ] **Step 2: 型検査が通ることを確認**

Run: `npx tsc --noEmit -p tsconfig.app.json`
Expected: エラーなし（新規ファイルが既存の型検査を壊さない）。

- [ ] **Step 3: コミット**

```bash
git add src/domain/types.ts
git commit -m "feat: コース生成の共通ドメイン型を追加"
```

---

## Task 3: パート分類（menu/parts.ts）

**Files:**
- Create: `src/menu/parts.ts`
- Test: `src/menu/parts.test.ts`

- [ ] **Step 1: 失敗するテストを書く**

Create `src/menu/parts.test.ts`:

```ts
import { describe, expect, test } from "vitest";
import {
  HEAVY_CATEGORIES,
  PART_MAX_SLOTS,
  PART_ORDER,
  categoryToPart,
} from "./parts";

describe("categoryToPart", () => {
  test("メイン系カテゴリは MAIN", () => {
    expect(categoryToPart("パスタ")).toBe("MAIN");
    expect(categoryToPart("ハンバーグ")).toBe("MAIN");
    expect(categoryToPart("ピザ")).toBe("MAIN");
    expect(categoryToPart("ドリア＆グラタン")).toBe("MAIN");
    expect(categoryToPart("チキン＆ステーキ")).toBe("MAIN");
  });

  test("前菜・おつまみは APPETIZER", () => {
    expect(categoryToPart("前菜")).toBe("APPETIZER");
    expect(categoryToPart("おつまみ")).toBe("APPETIZER");
  });

  test("サラダ・スープは SOUP_SALAD", () => {
    expect(categoryToPart("サラダ")).toBe("SOUP_SALAD");
    expect(categoryToPart("スープ")).toBe("SOUP_SALAD");
  });

  test("デザートは DESSERT、焼きたてパンは BREAD", () => {
    expect(categoryToPart("デザート")).toBe("DESSERT");
    expect(categoryToPart("焼きたてパン")).toBe("BREAD");
  });

  test("候補外カテゴリは null", () => {
    expect(categoryToPart("ライス")).toBeNull();
    expect(categoryToPart("トッピング")).toBeNull();
    expect(categoryToPart("ドリンクバー")).toBeNull();
    expect(categoryToPart("アルコール")).toBeNull();
    expect(categoryToPart("ワイン")).toBeNull();
    expect(categoryToPart("物販")).toBeNull();
  });

  test("未知カテゴリは null", () => {
    expect(categoryToPart("宇宙食")).toBeNull();
  });
});

describe("定数", () => {
  test("PART_ORDER は MAIN が先頭", () => {
    expect(PART_ORDER[0]).toBe("MAIN");
  });

  test("重い系は3カテゴリ", () => {
    expect(HEAVY_CATEGORIES.has("ハンバーグ")).toBe(true);
    expect(HEAVY_CATEGORIES.has("チキン＆ステーキ")).toBe(true);
    expect(HEAVY_CATEGORIES.has("ドリア＆グラタン")).toBe(true);
    expect(HEAVY_CATEGORIES.has("パスタ")).toBe(false);
  });

  test("シェアパートの最大枠数", () => {
    expect(PART_MAX_SLOTS.APPETIZER).toBe(2);
    expect(PART_MAX_SLOTS.SOUP_SALAD).toBe(1);
    expect(PART_MAX_SLOTS.DESSERT).toBe(2);
    expect(PART_MAX_SLOTS.BREAD).toBe(1);
  });
});
```

- [ ] **Step 2: 実行して失敗を確認**

Run: `npx vitest run src/menu/parts.test.ts`
Expected: FAIL（`Cannot find module './parts'`）。

- [ ] **Step 3: 実装**

Create `src/menu/parts.ts`:

```ts
import type { Part } from "../domain/types";

// サイゼリヤ17カテゴリ → パート。null はコースの候補外（トッピング/物販/ライス/
// ドリンクバー/アルコール/ワイン）。設計の「パート定義と優先度」表に対応する。
const CATEGORY_TO_PART: Record<string, Part | null> = {
  パスタ: "MAIN",
  ピザ: "MAIN",
  "ドリア＆グラタン": "MAIN",
  ハンバーグ: "MAIN",
  "チキン＆ステーキ": "MAIN",
  前菜: "APPETIZER",
  おつまみ: "APPETIZER",
  サラダ: "SOUP_SALAD",
  スープ: "SOUP_SALAD",
  デザート: "DESSERT",
  焼きたてパン: "BREAD",
  ライス: null,
  トッピング: null,
  ドリンクバー: null,
  アルコール: null,
  ワイン: null,
  物販: null,
};

export function categoryToPart(category: string): Part | null {
  return CATEGORY_TO_PART[category] ?? null;
}

// 予算配分の優先度順。MAIN が最優先。
export const PART_ORDER: Part[] = ["MAIN", "APPETIZER", "SOUP_SALAD", "DESSERT", "BREAD"];

// シェアパートの最大枠数（MAIN は人数分のため別扱い）。
export const PART_MAX_SLOTS: Record<Exclude<Part, "MAIN">, number> = {
  APPETIZER: 2,
  SOUP_SALAD: 1,
  DESSERT: 2,
  BREAD: 1,
};

// 「重いの」判定に使うカテゴリ（タグが無いためカテゴリで代用）。
export const HEAVY_CATEGORIES = new Set<string>([
  "ハンバーグ",
  "チキン＆ステーキ",
  "ドリア＆グラタン",
]);
```

- [ ] **Step 4: 実行して成功を確認**

Run: `npx vitest run src/menu/parts.test.ts`
Expected: PASS（全テスト green）。

- [ ] **Step 5: コミット**

```bash
git add src/menu/parts.ts src/menu/parts.test.ts
git commit -m "feat: カテゴリ→パート分類とパート定数を追加"
```

---

## Task 4: メニューカタログ（menu/catalog.ts）

**Files:**
- Create: `src/menu/catalog.ts`
- Test: `src/menu/catalog.test.ts`

`options` パースと `Product`→`MenuItem` 変換をテストする。`loadMenu`（`client` 呼び出し）はテストせず手で確認する。

- [ ] **Step 1: 失敗するテストを書く**

Create `src/menu/catalog.test.ts`:

```ts
import { describe, expect, test } from "vitest";
import { parseOptions, toMenuItem } from "./catalog";

describe("parseOptions", () => {
  test("JSON文字列をパースする", () => {
    const opts = parseOptions('{"category":"パスタ","spicy":true}');
    expect(opts.category).toBe("パスタ");
    expect(opts.spicy).toBe(true);
  });

  test("二重エンコードされた文字列もパースする", () => {
    const opts = parseOptions('"{\\"category\\":\\"パスタ\\"}"');
    expect(opts.category).toBe("パスタ");
  });

  test("壊れた文字列は空オブジェクト", () => {
    expect(parseOptions("not json")).toEqual({});
  });

  test("null/undefined は空オブジェクト", () => {
    expect(parseOptions(null)).toEqual({});
    expect(parseOptions(undefined)).toEqual({});
  });
});

describe("toMenuItem", () => {
  const base = {
    id: "product-carbonara",
    name: "カルボナーラ",
    price: 500,
    options: '{"category":"パスタ","allergens":["小麦","卵","乳"],"imageUrl":"/images/products/product-carbonara.jpg"}',
  };

  test("候補内カテゴリは MenuItem に変換される", () => {
    const item = toMenuItem(base);
    expect(item).not.toBeNull();
    expect(item?.part).toBe("MAIN");
    expect(item?.allergens).toEqual(["小麦", "卵", "乳"]);
    expect(item?.imageUrl).toBe("/images/products/product-carbonara.jpg");
    expect(item?.spicy).toBe(false);
    expect(item?.alcohol).toBe(false);
  });

  test("候補外カテゴリは null（コースに出さない）", () => {
    const item = toMenuItem({
      id: "product-rice",
      name: "ライス",
      price: 150,
      options: '{"category":"ライス"}',
    });
    expect(item).toBeNull();
  });

  test("category が無い商品は null", () => {
    const item = toMenuItem({ id: "x", name: "謎", price: 100, options: "{}" });
    expect(item).toBeNull();
  });

  test("allergens が無ければ空配列", () => {
    const item = toMenuItem({
      id: "product-grilled-potato",
      name: "ポテトのグリル",
      price: 300,
      options: '{"category":"前菜"}',
    });
    expect(item?.allergens).toEqual([]);
    expect(item?.part).toBe("APPETIZER");
  });
});
```

- [ ] **Step 2: 実行して失敗を確認**

Run: `npx vitest run src/menu/catalog.test.ts`
Expected: FAIL（`Cannot find module './catalog'`）。

- [ ] **Step 3: 実装**

Create `src/menu/catalog.ts`:

```ts
import { client } from "../lib/amplify";
import type { MenuItem } from "../domain/types";
import { categoryToPart } from "./parts";

// Product.options（a.json()）は文字列で届く。二重エンコードにも耐える
// （src/App.tsx:48-52 の既存ガードと同じ方針）。
interface RawOptions {
  category?: string;
  imageUrl?: string;
  spicy?: boolean;
  alcohol?: boolean;
  allergens?: string[];
}

export function parseOptions(raw: unknown): RawOptions {
  let value: unknown = raw;
  for (let i = 0; i < 2 && typeof value === "string"; i++) {
    try {
      value = JSON.parse(value);
    } catch {
      return {};
    }
  }
  return typeof value === "object" && value !== null ? (value as RawOptions) : {};
}

// list() の1商品の最小形。client の返す型に構造的に一致する。
interface RawProduct {
  id: string;
  name: string;
  price: number;
  options?: unknown;
}

// 候補外カテゴリ・category 欠落は null（コースに出さない）。
export function toMenuItem(product: RawProduct): MenuItem | null {
  const opts = parseOptions(product.options);
  if (opts.category === undefined) return null;
  const part = categoryToPart(opts.category);
  if (part === null) return null;
  return {
    id: product.id,
    name: product.name,
    price: product.price,
    category: opts.category,
    part,
    spicy: opts.spicy === true,
    alcohol: opts.alcohol === true,
    allergens: Array.isArray(opts.allergens) ? opts.allergens : [],
    imageUrl: typeof opts.imageUrl === "string" ? opts.imageUrl : undefined,
  };
}

// 全商品を取得し、候補内のみ MenuItem 化して返す。
// 95品は1ページに収まるが nextToken ループは念のため回す。
export async function loadMenu(): Promise<MenuItem[]> {
  const items: MenuItem[] = [];
  let nextToken: string | undefined;
  do {
    const { data, errors, nextToken: nt } = await client.models.Product.list({
      limit: 200,
      nextToken,
    });
    if (errors && errors.length > 0) {
      throw new Error(errors.map((e) => e.message).join("; "));
    }
    for (const p of data) {
      const item = toMenuItem(p as unknown as RawProduct);
      if (item !== null) items.push(item);
    }
    nextToken = nt ?? undefined;
  } while (nextToken);
  return items;
}
```

- [ ] **Step 4: 実行して成功を確認**

Run: `npx vitest run src/menu/catalog.test.ts`
Expected: PASS。

- [ ] **Step 5: コミット**

```bash
git add src/menu/catalog.ts src/menu/catalog.test.ts
git commit -m "feat: options パースと Product→MenuItem 変換・メニューロードを追加"
```

---

## Task 5: 予算配分（course/plan.ts）

**Files:**
- Create: `src/course/plan.ts`
- Test: `src/course/plan.test.ts`

設計「予算配分」の擬似コードを実装する。入力のプールはアレルゲン除外済みの想定。

- [ ] **Step 1: 失敗するテストを書く**

Create `src/course/plan.test.ts`:

```ts
import { describe, expect, test } from "vitest";
import type { MenuItem, Part } from "../domain/types";
import { planBudget } from "./plan";

// テスト用に最小の MenuItem を作る。
function item(id: string, price: number, part: Part): MenuItem {
  return { id, name: id, price, category: id, part, spicy: false, alcohol: false, allergens: [] };
}

const pools = {
  MAIN: [item("m1", 300, "MAIN"), item("m2", 1090, "MAIN")],
  APPETIZER: [item("a1", 200, "APPETIZER"), item("a2", 400, "APPETIZER")],
  SOUP_SALAD: [item("s1", 150, "SOUP_SALAD")],
  DESSERT: [item("d1", 250, "DESSERT")],
  BREAD: [item("b1", 150, "BREAD")],
};

describe("planBudget", () => {
  test("予算不足: メイン最安×人数に届かない", () => {
    // minMain=300, 4名 → 必要1200。予算1000。
    const plan = planBudget({ budget: 1000, memberCount: 4, pools });
    expect(plan.ok).toBe(false);
    if (!plan.ok) {
      expect(plan.reason).toBe("insufficient");
      expect(plan.required).toBe(1200);
    }
  });

  test("メインで使い切る: メインだけのコース", () => {
    // 4名 minMain=300 → reserved 1200。予算1300。残100では前菜最安200に届かない。
    const plan = planBudget({ budget: 1300, memberCount: 4, pools });
    expect(plan.ok).toBe(true);
    if (plan.ok) {
      expect(plan.slots.MAIN).toBe(4);
      expect(plan.slots.APPETIZER).toBe(0);
      expect(plan.slots.DESSERT).toBe(0);
    }
  });

  test("余裕あり: 前菜・サラダ・デザートまで枠が取れる", () => {
    // 2名 minMain=300 → reserved 600。予算3000、残2400。
    // 前菜: 200,200(最安200を2枠)→ reserved 1000。サラダ150→1150。デザ250,250→1650。パン150→1800。
    const plan = planBudget({ budget: 3000, memberCount: 2, pools });
    expect(plan.ok).toBe(true);
    if (plan.ok) {
      expect(plan.slots.MAIN).toBe(2);
      expect(plan.slots.APPETIZER).toBe(2);
      expect(plan.slots.SOUP_SALAD).toBe(1);
      expect(plan.slots.DESSERT).toBe(1); // DESSERT プールは1品しか無いが枠は最大2。最安250×2=500 ぶん確保可能でも枠上限はプール数と無関係に予算のみで決まる
      expect(plan.slots.BREAD).toBe(1);
    }
  });

  test("MAIN プールが空なら予算不足扱い", () => {
    const emptyMain = { ...pools, MAIN: [] };
    const plan = planBudget({ budget: 5000, memberCount: 2, pools: emptyMain });
    expect(plan.ok).toBe(false);
  });

  test("空パートは枠0のまま飛ばす", () => {
    const noDessert = { ...pools, DESSERT: [] as MenuItem[] };
    const plan = planBudget({ budget: 3000, memberCount: 2, pools: noDessert });
    expect(plan.ok).toBe(true);
    if (plan.ok) expect(plan.slots.DESSERT).toBe(0);
  });
});
```

- [ ] **Step 2: 実行して失敗を確認**

Run: `npx vitest run src/course/plan.test.ts`
Expected: FAIL（`Cannot find module './plan'`）。

- [ ] **Step 3: 実装**

Create `src/course/plan.ts`:

```ts
import type { MenuItem, Part } from "../domain/types";
import { PART_MAX_SLOTS } from "../menu/parts";

// アレルゲン除外済みの、パートごとの候補プール。
export type Pools = Record<Part, MenuItem[]>;

export type BudgetPlan =
  | { ok: true; slots: Record<Part, number> }
  | { ok: false; reason: "insufficient"; required: number };

function minPrice(items: MenuItem[]): number {
  return items.reduce((m, i) => Math.min(m, i.price), Infinity);
}

// 最低価格で見積もったときに各パートが何枠取れるかを返す。
// 実際に高い商品を Like すれば枠は減る（その再計算は pick 側）。
export function planBudget(input: {
  budget: number;
  memberCount: number;
  pools: Pools;
}): BudgetPlan {
  const { budget, memberCount, pools } = input;

  // MAIN が無ければコースが成立しない → 予算不足扱い。
  if (pools.MAIN.length === 0) {
    return { ok: false, reason: "insufficient", required: budget + 1 };
  }

  const minMain = minPrice(pools.MAIN);
  const requiredForMain = minMain * memberCount;
  if (budget < requiredForMain) {
    return { ok: false, reason: "insufficient", required: requiredForMain };
  }

  const slots: Record<Part, number> = {
    MAIN: memberCount,
    APPETIZER: 0,
    SOUP_SALAD: 0,
    DESSERT: 0,
    BREAD: 0,
  };
  let reserved = requiredForMain;

  const shareOrder: Array<Exclude<Part, "MAIN">> = [
    "APPETIZER",
    "SOUP_SALAD",
    "DESSERT",
    "BREAD",
  ];
  for (const part of shareOrder) {
    const pool = pools[part];
    if (pool.length === 0) continue;
    const minP = minPrice(pool);
    for (let k = 0; k < PART_MAX_SLOTS[part]; k++) {
      if (budget - reserved >= minP) {
        slots[part] += 1;
        reserved += minP;
      } else {
        break;
      }
    }
  }

  return { ok: true, slots };
}
```

- [ ] **Step 4: 実行して成功を確認**

Run: `npx vitest run src/course/plan.test.ts`
Expected: PASS。

- [ ] **Step 5: コミット**

```bash
git add src/course/plan.ts src/course/plan.test.ts
git commit -m "feat: 予算配分ロジックを追加"
```

---

## Task 6: カード選定（course/pick.ts）

**Files:**
- Create: `src/course/pick.ts`
- Test: `src/course/pick.test.ts`

フィルタ（アレルゲン・辛い除外・予算・重複）とスコアリング、次の1枚選定。

- [ ] **Step 1: 失敗するテストを書く**

Create `src/course/pick.test.ts`:

```ts
import { describe, expect, test } from "vitest";
import type { MenuItem } from "../domain/types";
import { emptyNopeTally, filterCandidates, pickNext, scoreItem } from "./pick";
import type { PickContext } from "./pick";

function item(overrides: Partial<MenuItem> & { id: string; price: number }): MenuItem {
  return {
    name: overrides.id,
    category: "パスタ",
    part: "MAIN",
    spicy: false,
    alcohol: false,
    allergens: [],
    ...overrides,
  };
}

function ctx(overrides: Partial<PickContext> = {}): PickContext {
  return {
    avoidAllergens: [],
    excludeSpicy: false,
    likedCategories: [],
    moodHeavy: false,
    nope: emptyNopeTally(),
    committedTotal: 0,
    afterMinPrice: 0,
    budget: 10000,
    likedIds: new Set(),
    nopedIds: new Set(),
    ...overrides,
  };
}

describe("filterCandidates", () => {
  test("アレルゲンを含む品を除外", () => {
    const pool = [item({ id: "a", price: 500, allergens: ["小麦"] }), item({ id: "b", price: 500 })];
    const out = filterCandidates(pool, ctx({ avoidAllergens: ["小麦"] }));
    expect(out.map((i) => i.id)).toEqual(["b"]);
  });

  test("辛い除外が有効なら spicy を除外", () => {
    const pool = [item({ id: "a", price: 500, spicy: true }), item({ id: "b", price: 500 })];
    const out = filterCandidates(pool, ctx({ excludeSpicy: true }));
    expect(out.map((i) => i.id)).toEqual(["b"]);
  });

  test("予算を超える品を除外（committed + price + afterMin > budget）", () => {
    const pool = [item({ id: "cheap", price: 300 }), item({ id: "pricey", price: 900 })];
    // committed 0, afterMin 200, budget 1000 → pricey 900+200=1100>1000 で除外
    const out = filterCandidates(pool, ctx({ afterMinPrice: 200, budget: 1000 }));
    expect(out.map((i) => i.id)).toEqual(["cheap"]);
  });

  test("Like済み・Nope済みを除外", () => {
    const pool = [item({ id: "a", price: 500 }), item({ id: "b", price: 500 }), item({ id: "c", price: 500 })];
    const out = filterCandidates(
      pool,
      ctx({ likedIds: new Set(["a"]), nopedIds: new Set(["b"]) }),
    );
    expect(out.map((i) => i.id)).toEqual(["c"]);
  });
});

describe("scoreItem", () => {
  test("重い系 + moodHeavy で -15", () => {
    const heavy = item({ id: "h", price: 500, category: "ハンバーグ" });
    expect(scoreItem(heavy, ctx({ moodHeavy: true }))).toBe(-15);
  });

  test("Nope理由「重い」回数×-10（重い系のみ）", () => {
    const heavy = item({ id: "h", price: 500, category: "ハンバーグ" });
    const light = item({ id: "l", price: 500, category: "パスタ" });
    const c = ctx({ nope: { ...emptyNopeTally(), heavy: 2 } });
    expect(scoreItem(heavy, c)).toBe(-20);
    expect(scoreItem(light, c)).toBe(0);
  });

  test("Nope理由「高い」で価格/100 を回数分減点", () => {
    const it = item({ id: "x", price: 800 });
    const c = ctx({ nope: { ...emptyNopeTally(), expensive: 1 } });
    expect(scoreItem(it, c)).toBe(-8);
  });

  test("同カテゴリの気分Nope 回数×-5", () => {
    const it = item({ id: "x", price: 500, category: "ピザ" });
    const c = ctx({ nope: { ...emptyNopeTally(), moodCategories: { ピザ: 1 } } });
    expect(scoreItem(it, c)).toBe(-5);
  });

  test("Like済みカテゴリと同一で -8", () => {
    const it = item({ id: "x", price: 500, category: "パスタ" });
    expect(scoreItem(it, ctx({ likedCategories: ["パスタ"] }))).toBe(-8);
  });
});

describe("pickNext", () => {
  test("フィルタ後の最高スコアを返す", () => {
    const pool = [
      item({ id: "pasta", price: 500, category: "パスタ" }),
      item({ id: "burger", price: 500, category: "ハンバーグ" }),
    ];
    // moodHeavy で burger は -15、pasta は 0 → pasta が選ばれる
    const out = pickNext(pool, ctx({ moodHeavy: true }));
    expect(out?.id).toBe("pasta");
  });

  test("候補が無ければ null", () => {
    const pool = [item({ id: "a", price: 500, allergens: ["小麦"] })];
    expect(pickNext(pool, ctx({ avoidAllergens: ["小麦"] }))).toBeNull();
  });

  test("同点は価格の安い方を優先", () => {
    const pool = [item({ id: "hi", price: 800 }), item({ id: "lo", price: 300 })];
    expect(pickNext(pool, ctx())?.id).toBe("lo");
  });
});
```

- [ ] **Step 2: 実行して失敗を確認**

Run: `npx vitest run src/course/pick.test.ts`
Expected: FAIL（`Cannot find module './pick'`）。

- [ ] **Step 3: 実装**

Create `src/course/pick.ts`:

```ts
import type { MenuItem } from "../domain/types";
import { HEAVY_CATEGORIES } from "../menu/parts";

// セッション全体で累積する Nope 理由の集計。
export interface NopeTally {
  heavy: number;
  expensive: number;
  moodCategories: Record<string, number>; // category -> 回数
}

export function emptyNopeTally(): NopeTally {
  return { heavy: 0, expensive: 0, moodCategories: {} };
}

export interface PickContext {
  avoidAllergens: string[]; // MAIN は担当者、シェアは全員の和集合
  excludeSpicy: boolean; // 誰かが「辛いの」を無しにした
  likedCategories: string[]; // 既に Like したカテゴリ（同カテゴリ減点用）
  moodHeavy: boolean; // 誰かが「重いの」を無しにした
  nope: NopeTally;
  committedTotal: number; // 確定済みの合計金額
  afterMinPrice: number; // この1枚より後の枠の最低価格合計
  budget: number;
  likedIds: Set<string>;
  nopedIds: Set<string>;
}

export function filterCandidates(pool: MenuItem[], ctx: PickContext): MenuItem[] {
  return pool.filter((i) => {
    if (ctx.likedIds.has(i.id)) return false;
    if (ctx.nopedIds.has(i.id)) return false;
    if (i.allergens.some((a) => ctx.avoidAllergens.includes(a))) return false;
    if (ctx.excludeSpicy && i.spicy) return false;
    // 予算内: 確定済み + この品 + 残り枠の最低価格 が予算以内
    if (ctx.committedTotal + i.price + ctx.afterMinPrice > ctx.budget) return false;
    return true;
  });
}

export function scoreItem(item: MenuItem, ctx: PickContext): number {
  let s = 0;
  const isHeavy = HEAVY_CATEGORIES.has(item.category);
  if (ctx.moodHeavy && isHeavy) s -= 15;
  if (isHeavy) s -= 10 * ctx.nope.heavy;
  s -= ctx.nope.expensive * (item.price / 100);
  s -= 5 * (ctx.nope.moodCategories[item.category] ?? 0);
  if (ctx.likedCategories.includes(item.category)) s -= 8;
  return s;
}

// フィルタ → 最高スコア。同点は価格昇順、さらに同点は id 昇順で安定させる。
export function pickNext(pool: MenuItem[], ctx: PickContext): MenuItem | null {
  const candidates = filterCandidates(pool, ctx);
  if (candidates.length === 0) return null;
  let best = candidates[0];
  let bestScore = scoreItem(best, ctx);
  for (const c of candidates.slice(1)) {
    const sc = scoreItem(c, ctx);
    if (
      sc > bestScore ||
      (sc === bestScore && c.price < best.price) ||
      (sc === bestScore && c.price === best.price && c.id < best.id)
    ) {
      best = c;
      bestScore = sc;
    }
  }
  return best;
}
```

- [ ] **Step 4: 実行して成功を確認**

Run: `npx vitest run src/course/pick.test.ts`
Expected: PASS。

- [ ] **Step 5: コミット**

```bash
git add src/course/pick.ts src/course/pick.test.ts
git commit -m "feat: カードのフィルタ・スコアリング・選定を追加"
```

---

## Task 7: 理由生成（course/reasons.ts）

**Files:**
- Create: `src/course/reasons.ts`
- Test: `src/course/reasons.test.ts`

- [ ] **Step 1: 失敗するテストを書く**

Create `src/course/reasons.test.ts`:

```ts
import { describe, expect, test } from "vitest";
import type { MenuItem } from "../domain/types";
import { buildReason } from "./reasons";

function item(overrides: Partial<MenuItem> & { id: string }): MenuItem {
  return {
    name: "カルボナーラ",
    price: 500,
    category: "パスタ",
    part: "MAIN",
    spicy: false,
    alcohol: false,
    allergens: [],
    ...overrides,
  };
}

describe("buildReason", () => {
  test("メインは担当者名を出す", () => {
    const r = buildReason(item({ id: "x", part: "MAIN" }), {
      assigneeName: "たろう",
      excludedByAllergen: null,
      remaining: 3000,
    });
    expect(r).toContain("たろう");
  });

  test("アレルゲンで大量除外が効いたら言及する", () => {
    const r = buildReason(item({ id: "x", part: "APPETIZER" }), {
      assigneeName: null,
      excludedByAllergen: { member: "ゆうこ", allergen: "小麦" },
      remaining: 3000,
    });
    expect(r).toContain("ゆうこ");
    expect(r).toContain("小麦");
  });

  test("残予算が少ないと抑えめの一言", () => {
    const r = buildReason(item({ id: "x", part: "APPETIZER" }), {
      assigneeName: null,
      excludedByAllergen: null,
      remaining: 400,
    });
    expect(r).toContain("400");
  });

  test("何も特筆が無くても空文字にはしない", () => {
    const r = buildReason(item({ id: "x", part: "DESSERT" }), {
      assigneeName: null,
      excludedByAllergen: null,
      remaining: 3000,
    });
    expect(r.length).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 2: 実行して失敗を確認**

Run: `npx vitest run src/course/reasons.test.ts`
Expected: FAIL（`Cannot find module './reasons'`）。

- [ ] **Step 3: 実装**

Create `src/course/reasons.ts`:

```ts
import type { MenuItem } from "../domain/types";

export interface ReasonContext {
  assigneeName: string | null; // MAIN のときの担当者
  excludedByAllergen: { member: string; allergen: string } | null; // 大量除外が効いたとき
  remaining: number; // 残予算
}

const PART_NUDGE: Record<string, string> = {
  APPETIZER: "まずは軽くつまめるものを",
  SOUP_SALAD: "そろそろ箸休めを",
  DESSERT: "締めに甘いものを",
  BREAD: "焼きたてを一つ",
  MAIN: "メインをどうぞ",
};

// 機械が勝手に決めている印象を「気を利かせている」に変えるための一言。
// 特筆事項を優先度順に拾い、無ければパートに応じた nudge を返す。
export function buildReason(item: MenuItem, ctx: ReasonContext): string {
  if (ctx.assigneeName !== null) {
    return `${ctx.assigneeName}さんの分。${item.name}を選びました`;
  }
  if (ctx.excludedByAllergen !== null) {
    const { member, allergen } = ctx.excludedByAllergen;
    return `${allergen}NGの${member}さんがいるので、これを`;
  }
  if (ctx.remaining < 600) {
    return `残り${ctx.remaining}円。ここは抑えめに`;
  }
  return PART_NUDGE[item.part] ?? "これはどうでしょう";
}
```

- [ ] **Step 4: 実行して成功を確認**

Run: `npx vitest run src/course/reasons.test.ts`
Expected: PASS。

- [ ] **Step 5: コミット**

```bash
git add src/course/reasons.ts src/course/reasons.test.ts
git commit -m "feat: カードの理由文生成を追加"
```

---

## Task 8: セッション状態遷移（session/reducer.ts）

**Files:**
- Create: `src/session/reducer.ts`
- Test: `src/session/reducer.test.ts`

フェーズ遷移を純粋 reducer で持つ。スワイプ中の一時状態（liked/noped/現在パート）は SwipeDeck のローカルに置き、確定コースだけを reducer に渡す。

- [ ] **Step 1: 失敗するテストを書く**

Create `src/session/reducer.test.ts`:

```ts
import { describe, expect, test } from "vitest";
import type { CommittedItem, MenuItem } from "../domain/types";
import { initialSession, sessionReducer } from "./reducer";

function committed(id: string): CommittedItem {
  const item: MenuItem = {
    id,
    name: id,
    price: 500,
    category: "パスタ",
    part: "MAIN",
    spicy: false,
    alcohol: false,
    allergens: [],
  };
  return { item, part: "MAIN" };
}

describe("sessionReducer", () => {
  test("初期はフェーズ setup", () => {
    expect(initialSession().phase).toBe("setup");
  });

  test("ADD_MEMBER でメンバーが増える", () => {
    const s = sessionReducer(initialSession(), {
      type: "ADD_MEMBER",
      name: "たろう",
      allergens: ["小麦"],
      moods: ["spicy"],
    });
    expect(s.members).toHaveLength(1);
    expect(s.members[0].name).toBe("たろう");
    expect(s.members[0].id).not.toBe("");
  });

  test("FINISH_SEATING: メンバー0人なら setup のまま", () => {
    const s = sessionReducer(initialSession(), { type: "FINISH_SEATING" });
    expect(s.phase).toBe("setup");
  });

  test("FINISH_SEATING: 1人以上で budget へ", () => {
    let s = sessionReducer(initialSession(), {
      type: "ADD_MEMBER",
      name: "たろう",
      allergens: [],
      moods: [],
    });
    s = sessionReducer(s, { type: "FINISH_SEATING" });
    expect(s.phase).toBe("budget");
  });

  test("SET_BUDGET で swipe へ", () => {
    let s = sessionReducer(initialSession(), {
      type: "ADD_MEMBER",
      name: "t",
      allergens: [],
      moods: [],
    });
    s = sessionReducer(s, { type: "FINISH_SEATING" });
    s = sessionReducer(s, { type: "SET_BUDGET", perPerson: 1000 });
    expect(s.phase).toBe("swipe");
    expect(s.perPersonBudget).toBe(1000);
  });

  test("SET_COURSE で running へ", () => {
    const s = sessionReducer(
      { ...initialSession(), phase: "swipe" },
      { type: "SET_COURSE", course: [committed("m1")] },
    );
    expect(s.phase).toBe("running");
    expect(s.course).toHaveLength(1);
  });

  test("FINISH で done へ", () => {
    const s = sessionReducer({ ...initialSession(), phase: "running" }, { type: "FINISH" });
    expect(s.phase).toBe("done");
  });

  test("RESET で初期に戻る", () => {
    const s = sessionReducer({ ...initialSession(), phase: "done" }, { type: "RESET" });
    expect(s.phase).toBe("setup");
    expect(s.members).toHaveLength(0);
  });

  test("HYDRATE で状態を丸ごと復元", () => {
    const saved = { ...initialSession(), phase: "budget" as const, perPersonBudget: 800 };
    const s = sessionReducer(initialSession(), { type: "HYDRATE", state: saved });
    expect(s.phase).toBe("budget");
    expect(s.perPersonBudget).toBe(800);
  });
});
```

- [ ] **Step 2: 実行して失敗を確認**

Run: `npx vitest run src/session/reducer.test.ts`
Expected: FAIL（`Cannot find module './reducer'`）。

- [ ] **Step 3: 実装**

Create `src/session/reducer.ts`:

```ts
import type { CommittedItem, Member, MoodExclusion } from "../domain/types";

export type Phase = "setup" | "budget" | "swipe" | "running" | "done";

export interface SessionState {
  phase: Phase;
  members: Member[];
  perPersonBudget: number;
  course: CommittedItem[];
}

export type SessionAction =
  | { type: "ADD_MEMBER"; name: string; allergens: string[]; moods: MoodExclusion[] }
  | { type: "FINISH_SEATING" }
  | { type: "SET_BUDGET"; perPerson: number }
  | { type: "SET_COURSE"; course: CommittedItem[] }
  | { type: "FINISH" }
  | { type: "RESET" }
  | { type: "HYDRATE"; state: SessionState };

export function initialSession(): SessionState {
  return { phase: "setup", members: [], perPersonBudget: 0, course: [] };
}

export function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case "ADD_MEMBER":
      return {
        ...state,
        members: [
          ...state.members,
          {
            id: crypto.randomUUID(),
            name: action.name,
            allergens: action.allergens,
            moods: action.moods,
          },
        ],
      };
    case "FINISH_SEATING":
      if (state.members.length === 0) return state;
      return { ...state, phase: "budget" };
    case "SET_BUDGET":
      return { ...state, phase: "swipe", perPersonBudget: action.perPerson };
    case "SET_COURSE":
      return { ...state, phase: "running", course: action.course };
    case "FINISH":
      return { ...state, phase: "done" };
    case "RESET":
      return initialSession();
    case "HYDRATE":
      return action.state;
    default:
      return state;
  }
}
```

- [ ] **Step 4: 実行して成功を確認**

Run: `npx vitest run src/session/reducer.test.ts`
Expected: PASS。

- [ ] **Step 5: コミット**

```bash
git add src/session/reducer.ts src/session/reducer.test.ts
git commit -m "feat: セッションのフェーズ状態遷移を追加"
```

---

## Task 9: 永続化（session/storage.ts）

**Files:**
- Create: `src/session/storage.ts`
- Test: `src/session/storage.test.ts`

`localStorage` に依存を注入できる形にして node 環境でテストする。

- [ ] **Step 1: 失敗するテストを書く**

Create `src/session/storage.test.ts`:

```ts
import { describe, expect, test } from "vitest";
import { initialSession } from "./reducer";
import { clearSession, loadSession, saveSession } from "./storage";

// node 環境には localStorage が無いのでインメモリ実装を注入する。
function fakeStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

describe("storage", () => {
  test("保存した状態を読み戻せる", () => {
    const store = fakeStorage();
    const state = { ...initialSession(), phase: "budget" as const, perPersonBudget: 900 };
    saveSession(state, store);
    const loaded = loadSession(store);
    expect(loaded?.phase).toBe("budget");
    expect(loaded?.perPersonBudget).toBe(900);
  });

  test("何も無ければ null", () => {
    expect(loadSession(fakeStorage())).toBeNull();
  });

  test("壊れた JSON は null", () => {
    const store = fakeStorage();
    store.setItem("saize-omakase-session", "{ broken");
    expect(loadSession(store)).toBeNull();
  });

  test("clearSession で消える", () => {
    const store = fakeStorage();
    saveSession(initialSession(), store);
    clearSession(store);
    expect(loadSession(store)).toBeNull();
  });
});
```

- [ ] **Step 2: 実行して失敗を確認**

Run: `npx vitest run src/session/storage.test.ts`
Expected: FAIL（`Cannot find module './storage'`）。

- [ ] **Step 3: 実装**

Create `src/session/storage.ts`:

```ts
import type { SessionState } from "./reducer";

const KEY = "saize-omakase-session";

// テスト注入できるよう最小インターフェースで受ける。既定はブラウザの localStorage。
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function defaultStore(): Store | null {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

export function saveSession(state: SessionState, store: Store | null = defaultStore()): void {
  if (store === null) return;
  try {
    store.setItem(KEY, JSON.stringify(state));
  } catch {
    // 容量超過等は黙って諦める（永続化は必須ではない）
  }
}

export function loadSession(store: Store | null = defaultStore()): SessionState | null {
  if (store === null) return null;
  const raw = store.getItem(KEY);
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as SessionState;
  } catch {
    return null;
  }
}

export function clearSession(store: Store | null = defaultStore()): void {
  if (store === null) return;
  store.removeItem(KEY);
}
```

- [ ] **Step 4: 実行して成功を確認**

Run: `npx vitest run src/session/storage.test.ts`
Expected: PASS。

- [ ] **Step 5: 全テストをまとめて確認**

Run: `npm test`
Expected: 全 test ファイルが PASS。

- [ ] **Step 6: コミット**

```bash
git add src/session/storage.ts src/session/storage.test.ts
git commit -m "feat: セッションの localStorage 永続化を追加"
```

---

## Task 10: seed へアレルゲンを追加

**Files:**
- Modify: `amplify/seed/seed.ts`（`PRODUCTS` 定義の各 `options`）

`options` に `allergens: string[]` を足す。`category` / `imageUrl` 等は既存のまま。**全95品**に付与する。対象アレルゲン: えび / かに / 小麦 / そば / 卵 / 乳 / 落花生 / いか / 大豆 / 鶏肉 / 豚肉 / 牛肉 / ごま。サイゼリヤ公式アレルゲン表を参照し、不明な品は推定で埋めてよい（画面に「参考値」の断り書きを出すため）。

- [ ] **Step 1: 数品で書式を確認**

`amplify/seed/seed.ts` の `PRODUCTS` 配列で、代表的な数品に `allergens` を追加する。例（前菜〜パスタ）:

```ts
  { id: "product-escargot", name: "エスカルゴのオーブン焼き", price: 400, options: { category: "前菜", allergens: ["乳"] } },
  { id: "product-spicy-chicken", name: "辛味チキン", price: 300, options: { category: "前菜", spicy: true, allergens: ["小麦", "大豆", "鶏肉"] } },
  { id: "product-carbonara", name: "カルボナーラ", price: 500, options: { category: "パスタ", allergens: ["小麦", "卵", "乳", "豚肉"] } },
  { id: "product-peperoncino", name: "ペペロンチーノ", price: 300, options: { category: "パスタ", spicy: true, allergens: ["小麦"] } },
  { id: "product-pizza-margherita", name: "バッファローモッツァレラのマルゲリータピザ", price: 400, options: { category: "ピザ", allergens: ["小麦", "乳"] } },
  { id: "product-shrimp-salad", name: "小エビのサラダ", price: 350, options: { category: "サラダ", allergens: ["えび"] } },
```

- [ ] **Step 2: 残りの全品に付与する**

`PRODUCTS` の全エントリに `allergens` を追加する。飲み物・物販（候補外）も含め全95品に付ける（コースに出ないが、データとして一貫させる）。アレルゲンが無い品は `allergens: []` を明示する。

判断基準（公式表が引けない場合の推定ルール）:
- パスタ・ピザ・パン・ドリア・グラタン・ハンバーグ・フォッカチオ → `小麦` を含む
- 乳製品・チーズ・クリーム・ジェラート・プリン・カルボナーラ → `乳`
- 半熟卵・カルボナーラ・ティラミス・プリン → `卵`
- えび・シュリンプ → `えび`、いか・セピア → `いか`、ムール貝・ボンゴレ → 甲殻類は無いが軟体。`allergens` に該当が無ければ空でよい
- 肉料理 → `鶏肉`/`豚肉`/`牛肉` のうち該当するもの
- ワイン・ビール・ドリンク・オリーブオイル・ドレッシング → `[]`（該当薄）

- [ ] **Step 3: 型崩れが無いか確認**

Run: `npx tsc --noEmit -p amplify/tsconfig.json`
Expected: エラーなし。`SeedProduct` の `options` 型（`{ category: string; [key: string]: unknown }`）は追加キーを受けるため型は通る。

- [ ] **Step 4: コミット**

```bash
git add amplify/seed/seed.ts
git commit -m "feat: seed の商品にアレルゲンを追加"
```

> **注意:** この変更を DB に反映するには別ターミナルで `npm run seed` を実行する（sandbox 起動中に限る）。`seed.ts` は宣言的同期のため再実行で反映される。反映は実装完了後の手動確認フェーズ（Task 16）で行う。

---

## Task 11: 席作り画面（SeatSetup）

**Files:**
- Create: `src/screens/SeatSetup.tsx`
- Modify: `src/app.css`（Task 15 で作成。ここでは仮に最小 class を使う）

端末を回して1人ずつ入力。入力後は画面を伏せ、次の人へ。テストは書かず手で確認する（UI）。

- [ ] **Step 1: アレルゲン選択肢を定義して画面を実装**

Create `src/screens/SeatSetup.tsx`:

```tsx
import { useState } from "react";
import type { Member, MoodExclusion } from "../domain/types";

// フェーズ0で選べるアレルゲン（seed の付与対象と揃える）。
const ALLERGEN_CHOICES = [
  "えび", "かに", "小麦", "そば", "卵", "乳", "落花生",
  "いか", "大豆", "鶏肉", "豚肉", "牛肉", "ごま",
];

const MOOD_CHOICES: Array<{ key: MoodExclusion; label: string }> = [
  { key: "spicy", label: "辛いの" },
  { key: "heavy", label: "重いの" },
];

interface Props {
  members: Member[];
  onAddMember: (name: string, allergens: string[], moods: MoodExclusion[]) => void;
  onFinish: () => void;
}

// 端末を回す前提: "handoff"（次の人へ、の伏せ画面）と "input"（入力中）を交互に見せる。
type Screen = "handoff" | "input";

export function SeatSetup({ members, onAddMember, onFinish }: Props) {
  const [screen, setScreen] = useState<Screen>(members.length === 0 ? "input" : "handoff");
  const [name, setName] = useState("");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [moods, setMoods] = useState<MoodExclusion[]>([]);

  function toggle<T>(list: T[], value: T): T[] {
    return list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
  }

  function submitMember() {
    if (name.trim() === "") return;
    onAddMember(name.trim(), allergens, moods);
    setName("");
    setAllergens([]);
    setMoods([]);
    setScreen("handoff");
  }

  if (screen === "handoff") {
    return (
      <div className="screen seat-handoff" data-testid="seat-handoff">
        <p className="handoff-count">{members.length}人が入力済み</p>
        <h1>この端末を次の人へ渡してください</h1>
        <button type="button" data-testid="seat-next-person" onClick={() => setScreen("input")}>
          受け取った（入力する）
        </button>
        {members.length >= 1 && (
          <button type="button" data-testid="seat-finish" className="secondary" onClick={onFinish}>
            全員そろった（{members.length}名で始める）
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="screen seat-input" data-testid="seat-input">
      <h1>あなたのこと、教えてください</h1>
      <label>
        ニックネーム
        <input
          data-testid="seat-name-input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="なまえ"
        />
      </label>

      <h2>食べられないもの</h2>
      <p className="disclaimer">
        ※参考値です。実際のアレルギー対応は店舗にご確認ください
      </p>
      <div className="tile-grid">
        {ALLERGEN_CHOICES.map((a) => (
          <button
            key={a}
            type="button"
            className={`tile ${allergens.includes(a) ? "selected" : ""}`}
            onClick={() => setAllergens((prev) => toggle(prev, a))}
          >
            {a}
          </button>
        ))}
      </div>

      <h2>今日は無しにするもの</h2>
      <div className="tile-grid">
        {MOOD_CHOICES.map((m) => (
          <button
            key={m.key}
            type="button"
            className={`tile ${moods.includes(m.key) ? "selected" : ""}`}
            onClick={() => setMoods((prev) => toggle(prev, m.key))}
          >
            {m.label}
          </button>
        ))}
      </div>

      <button
        type="button"
        data-testid="seat-submit"
        disabled={name.trim() === ""}
        onClick={submitMember}
      >
        入力おわり（次の人へ）
      </button>
    </div>
  );
}
```

- [ ] **Step 2: 型検査**

Run: `npx tsc --noEmit -p tsconfig.app.json`
Expected: エラーなし。

- [ ] **Step 3: コミット**

```bash
git add src/screens/SeatSetup.tsx
git commit -m "feat: 席作り画面（端末を回す）を追加"
```

---

## Task 12: 予算画面（BudgetSetup）

**Files:**
- Create: `src/screens/BudgetSetup.tsx`

予算入力と、メイン最安×人数に届かない場合の予算不足表示。予算不足判定は `planBudget` を使わず、メイン最安だけで軽く判定する（プール全体はまだ組まないため、ここでは「メイン最安×人数」の下限だけ見る）。

- [ ] **Step 1: 実装**

Create `src/screens/BudgetSetup.tsx`:

```tsx
import { useState } from "react";
import type { MenuItem } from "../domain/types";

interface Props {
  memberCount: number;
  menu: MenuItem[];
  onConfirm: (perPerson: number) => void;
}

// メインの最安値。予算下限の判定に使う。
function minMainPrice(menu: MenuItem[]): number {
  return menu
    .filter((i) => i.part === "MAIN")
    .reduce((m, i) => Math.min(m, i.price), Infinity);
}

const PRESETS = [800, 1000, 1500, 2000];

export function BudgetSetup({ memberCount, menu, onConfirm }: Props) {
  const [perPerson, setPerPerson] = useState<number>(1000);
  const minMain = minMainPrice(menu);
  const total = perPerson * memberCount;
  const enough = total >= minMain * memberCount;

  return (
    <div className="screen budget" data-testid="budget-screen">
      <h1>1人あたり、いくらまで？</h1>
      <p className="member-count">{memberCount}名</p>

      <div className="tile-grid">
        {PRESETS.map((p) => (
          <button
            key={p}
            type="button"
            className={`tile ${perPerson === p ? "selected" : ""}`}
            onClick={() => setPerPerson(p)}
          >
            {p}円
          </button>
        ))}
      </div>

      <label>
        自由入力
        <input
          type="number"
          data-testid="budget-input"
          value={perPerson}
          min={0}
          step={100}
          onChange={(e) => setPerPerson(Number(e.target.value))}
        />
      </label>

      <p className="budget-total" data-testid="budget-total">
        合計 {total}円まで
      </p>

      {!enough && (
        <p className="error" data-testid="budget-insufficient">
          予算が足りません。1人あたり{minMain}円以上にしてください
        </p>
      )}

      <button
        type="button"
        data-testid="budget-confirm"
        disabled={!enough}
        onClick={() => onConfirm(perPerson)}
      >
        この予算でコースを組む
      </button>
    </div>
  );
}
```

- [ ] **Step 2: 型検査**

Run: `npx tsc --noEmit -p tsconfig.app.json`
Expected: エラーなし。

- [ ] **Step 3: コミット**

```bash
git add src/screens/BudgetSetup.tsx
git commit -m "feat: 予算画面を追加"
```

---

## Task 13: スワイプフックとデッキ画面（SwipeDeck）

**Files:**
- Create: `src/hooks/useSwipe.ts`
- Create: `src/screens/SwipeDeck.tsx`

ここがコース確定ロジックの UI 統合点。`plan`/`pick`/`reasons` を組み合わせる。

- [ ] **Step 1: スワイプフックを実装**

Create `src/hooks/useSwipe.ts`:

```ts
import { useRef, useState } from "react";

export interface SwipeState {
  dx: number; // 中心からの横移動量(px)
  dragging: boolean;
}

interface Handlers {
  onPointerDown: (e: React.PointerEvent) => void;
  onPointerMove: (e: React.PointerEvent) => void;
  onPointerUp: (e: React.PointerEvent) => void;
}

// 横ドラッグを検出し、閾値を超えて離したら onDecide(dir) を呼ぶ。
// 閾値未満なら中央へ戻す（dx=0）。
export function useSwipe(
  onDecide: (dir: "like" | "nope") => void,
  threshold = 120,
): { state: SwipeState; handlers: Handlers } {
  const [state, setState] = useState<SwipeState>({ dx: 0, dragging: false });
  const startX = useRef(0);

  return {
    state,
    handlers: {
      onPointerDown: (e) => {
        startX.current = e.clientX;
        setState({ dx: 0, dragging: true });
        (e.target as Element).setPointerCapture?.(e.pointerId);
      },
      onPointerMove: (e) => {
        setState((s) => (s.dragging ? { ...s, dx: e.clientX - startX.current } : s));
      },
      onPointerUp: () => {
        setState((s) => {
          if (s.dx > threshold) onDecide("like");
          else if (s.dx < -threshold) onDecide("nope");
          return { dx: 0, dragging: false };
        });
      },
    },
  };
}
```

- [ ] **Step 2: デッキ画面を実装**

Create `src/screens/SwipeDeck.tsx`:

```tsx
import { useMemo, useState } from "react";
import type { CommittedItem, MenuItem, Member, NopeReason, Part } from "../domain/types";
import { PART_ORDER } from "../menu/parts";
import { planBudget, type Pools } from "../course/plan";
import { emptyNopeTally, pickNext, type NopeTally, type PickContext } from "../course/pick";
import { buildReason } from "../course/reasons";
import { useSwipe } from "../hooks/useSwipe";

interface Props {
  menu: MenuItem[];
  members: Member[];
  perPersonBudget: number;
  onCourseReady: (course: CommittedItem[]) => void;
  onInsufficient: (required: number) => void;
}

const PART_LABEL: Record<Part, string> = {
  MAIN: "メイン",
  APPETIZER: "前菜",
  SOUP_SALAD: "サラダ・スープ",
  DESSERT: "デザート",
  BREAD: "焼きたてパン",
};

const NOPE_LABELS: Array<{ key: NopeReason; label: string }> = [
  { key: "heavy", label: "重い" },
  { key: "expensive", label: "高い" },
  { key: "mood", label: "気分じゃない" },
];

// パートごとにアレルゲン除外したプールを作る。
function buildPools(menu: MenuItem[], members: Member[]): Pools {
  const allAllergens = [...new Set(members.flatMap((m) => m.allergens))];
  const pools: Pools = { MAIN: [], APPETIZER: [], SOUP_SALAD: [], DESSERT: [], BREAD: [] };
  for (const item of menu) {
    // シェアパートは全員のアレルゲンで除外。MAIN は担当者ごとに後で絞るのでここでは残す。
    if (item.part !== "MAIN" && item.allergens.some((a) => allAllergens.includes(a))) continue;
    pools[item.part].push(item);
  }
  return pools;
}

export function SwipeDeck({ menu, members, perPersonBudget, onCourseReady, onInsufficient }: Props) {
  const budget = perPersonBudget * members.length;
  const pools = useMemo(() => buildPools(menu, members), [menu, members]);

  // 予算配分（枠数）。マウント時に1回。
  const plan = useMemo(
    () => planBudget({ budget, memberCount: members.length, pools }),
    [budget, members.length, pools],
  );

  // 進行状態
  const [committed, setCommitted] = useState<CommittedItem[]>([]);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [nopedIds, setNopedIds] = useState<Set<string>>(new Set());
  const [nope, setNope] = useState<NopeTally>(emptyNopeTally());
  // 選ぶべき「枠」の並びを作る（MAIN×人数 → シェア各枠）
  const [slotIndex, setSlotIndex] = useState(0);
  const [pendingNope, setPendingNope] = useState<MenuItem | null>(null);

  // 予算不足なら即通知
  if (!plan.ok) {
    onInsufficient(plan.required);
    return null;
  }

  // 枠列を組む: MAIN は members 各人、その後シェアパートを枠数ぶん。
  const slots = useMemo<Array<{ part: Part; assignee?: Member }>>(() => {
    const list: Array<{ part: Part; assignee?: Member }> = [];
    for (const m of members) list.push({ part: "MAIN", assignee: m });
    for (const part of PART_ORDER) {
      if (part === "MAIN") continue;
      for (let k = 0; k < plan.slots[part]; k++) list.push({ part });
    }
    return list;
  }, [members, plan.slots]);

  const committedTotal = committed.reduce((s, c) => s + c.item.price, 0);

  // 現在の枠から次のカードを選ぶ。
  const current = useMemo(() => {
    if (slotIndex >= slots.length) return null;
    const slot = slots[slotIndex];
    const avoidAllergens =
      slot.part === "MAIN" && slot.assignee
        ? slot.assignee.allergens
        : [...new Set(members.flatMap((m) => m.allergens))];
    const excludeSpicy =
      slot.part === "MAIN" && slot.assignee
        ? slot.assignee.moods.includes("spicy")
        : members.some((m) => m.moods.includes("spicy"));
    const moodHeavy = members.some((m) => m.moods.includes("heavy"));
    // 残り枠の最低価格合計（この枠より後）
    const afterMinPrice = slots
      .slice(slotIndex + 1)
      .reduce((sum, s) => sum + minPartPrice(pools[s.part]), 0);
    const ctx: PickContext = {
      avoidAllergens,
      excludeSpicy,
      likedCategories: committed.map((c) => c.item.category),
      moodHeavy,
      nope,
      committedTotal,
      afterMinPrice,
      budget,
      likedIds,
      nopedIds,
    };
    const item = pickNext(pools[slot.part], ctx);
    return item ? { item, slot } : null;
  }, [slotIndex, slots, pools, members, committed, nope, committedTotal, budget, likedIds, nopedIds]);

  // 現在の枠で候補が尽きたらその枠を飛ばす。
  if (slotIndex < slots.length && current === null) {
    // 次の枠へ
    setSlotIndex((i) => i + 1);
  }

  // 全枠を消化したらコース確定。
  if (slotIndex >= slots.length && committed.length > 0) {
    onCourseReady(committed);
    return null;
  }

  const { state: swipe, handlers } = useSwipe((dir) => {
    if (!current) return;
    if (dir === "like") like();
    else setPendingNope(current.item);
  });

  function like() {
    if (!current) return;
    setCommitted((prev) => [
      ...prev,
      { item: current.item, part: current.slot.part, assigneeId: current.slot.assignee?.id },
    ]);
    setLikedIds((prev) => new Set(prev).add(current.item.id));
    setSlotIndex((i) => i + 1);
  }

  function confirmNope(reason: NopeReason) {
    if (!pendingNope) return;
    setNopedIds((prev) => new Set(prev).add(pendingNope.id));
    setNope((prev) => applyNope(prev, reason, pendingNope.category));
    setPendingNope(null);
    // slotIndex は進めない（同じ枠で次のカードを出す）
  }

  if (!current) {
    return <div className="screen" data-testid="swipe-empty">候補を探しています…</div>;
  }

  const reasonText = buildReason(current.item, {
    assigneeName: current.slot.assignee?.name ?? null,
    excludedByAllergen: findAllergenExclusion(members),
    remaining: budget - committedTotal,
  });

  const rotate = swipe.dx / 20;

  return (
    <div className="screen swipe-deck" data-testid="swipe-deck">
      <div className="deck-header">
        <span className="part-label" data-testid="current-part">
          いま{PART_LABEL[current.slot.part]}を選んでいます
        </span>
        <span className="remaining" data-testid="remaining-budget">
          残り {budget - committedTotal}円
        </span>
      </div>

      <div
        className="card"
        data-testid="swipe-card"
        style={{ transform: `translateX(${swipe.dx}px) rotate(${rotate}deg)` }}
        {...handlers}
      >
        {current.item.imageUrl ? (
          <img
            className="card-image"
            src={current.item.imageUrl}
            alt={current.item.name}
            onError={(e) => (e.currentTarget.style.visibility = "hidden")}
          />
        ) : (
          <div className="card-image placeholder">{current.item.name}</div>
        )}
        <div className="card-body">
          <h2>{current.item.name}</h2>
          <p className="price">{current.item.price}円</p>
          <p className="reason" data-testid="card-reason">{reasonText}</p>
        </div>
        {swipe.dx > 40 && <div className="stamp like">LIKE</div>}
        {swipe.dx < -40 && <div className="stamp nope">NOPE</div>}
      </div>

      <div className="deck-buttons">
        <button type="button" data-testid="nope-button" className="nope" onClick={() => setPendingNope(current.item)}>
          NOPE
        </button>
        <button type="button" data-testid="like-button" className="like" onClick={like}>
          LIKE
        </button>
      </div>

      {pendingNope && (
        <div className="nope-reasons" data-testid="nope-reasons">
          <p>なんで？</p>
          {NOPE_LABELS.map((n) => (
            <button key={n.key} type="button" onClick={() => confirmNope(n.key)}>
              {n.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// --- ヘルパー（このファイル内に閉じる） ---

function minPartPrice(items: MenuItem[]): number {
  if (items.length === 0) return 0;
  return items.reduce((m, i) => Math.min(m, i.price), Infinity);
}

function applyNope(tally: NopeTally, reason: NopeReason, category: string): NopeTally {
  if (reason === "heavy") return { ...tally, heavy: tally.heavy + 1 };
  if (reason === "expensive") return { ...tally, expensive: tally.expensive + 1 };
  return {
    ...tally,
    moodCategories: { ...tally.moodCategories, [category]: (tally.moodCategories[category] ?? 0) + 1 },
  };
}

// 「小麦NGのたろうさんがいるので」のような大量除外の言及材料を1件返す（無ければ null）。
function findAllergenExclusion(members: Member[]): { member: string; allergen: string } | null {
  for (const m of members) {
    if (m.allergens.length > 0) return { member: m.name, allergen: m.allergens[0] };
  }
  return null;
}
```

- [ ] **Step 3: フックの実行順序を修正（React ルール）**

`useSwipe` は条件付き `return null` の後で呼んではいけない（Hooks は毎回同じ順序で呼ぶ）。Step 2 のコードは早期 return の後にフックがある構造なので、**全ての `useMemo`/`useState`/`useSwipe` をコンポーネント冒頭に集め、早期 return はフック呼び出しの後に置く**よう並べ替える。具体的には：

1. すべての `useState` / `useMemo` / `useSwipe` を関数の先頭に移動する
2. `if (!plan.ok) { onInsufficient(...); return null; }` などの早期 return は、全フック呼び出しより **後** に置く
3. `plan` は union 型（`{ok:true;slots} | {ok:false;...}`）のため、`plan.slots` を読むフック（`slots` の `useMemo`）では `plan.ok ? plan.slots[part] : 0` のように必ず `plan.ok` で絞り込む。絞り込まないと型エラーになる
4. `onInsufficient` `onCourseReady` の副作用呼び出しは、レンダー中に呼ぶと警告が出るため `useEffect` に包む:

```tsx
import { useEffect } from "react";

// 予算不足の通知
useEffect(() => {
  if (!plan.ok) onInsufficient(plan.required);
}, [plan, onInsufficient]);

// コース確定の通知
useEffect(() => {
  if (slotIndex >= slots.length && committed.length > 0) onCourseReady(committed);
}, [slotIndex, slots.length, committed, onCourseReady]);

// 候補枯渇で枠を飛ばす
useEffect(() => {
  if (plan.ok && slotIndex < slots.length && current === null) setSlotIndex((i) => i + 1);
}, [plan.ok, slotIndex, slots.length, current]);
```

そのうえで、レンダー本体は `if (!plan.ok) return null;` → `if (!current) return <...>;` の順でガードする。**この並べ替えを行ってから次のステップへ進むこと。**

- [ ] **Step 4: 型検査**

Run: `npx tsc --noEmit -p tsconfig.app.json`
Expected: エラーなし。フックが条件分岐の外にあることを目視で確認する。

- [ ] **Step 5: コミット**

```bash
git add src/hooks/useSwipe.ts src/screens/SwipeDeck.tsx
git commit -m "feat: スワイプデッキとドラッグフックを追加"
```

---

## Task 14: 進行表と完走画面（CourseProgress / Finished）+ 逐次発注（runner）

**Files:**
- Create: `src/orders/runner.ts`
- Create: `src/screens/CourseProgress.tsx`
- Create: `src/screens/Finished.tsx`

- [ ] **Step 1: 逐次発注フックを実装**

Create `src/orders/runner.ts`:

```ts
import { useEffect, useRef, useState } from "react";
import { events, type EventsChannel } from "aws-amplify/data";
import { client } from "../lib/amplify";
import type { CommittedItem } from "../domain/types";
import type { OrderStatus } from "../../amplify/functions/shared/types";

export interface DishState {
  index: number;
  item: CommittedItem;
  orderId?: string;
  status: OrderStatus | "PENDING" | "ERROR";
}

const TABLE_ID = "table-1";

// items は placeOrder が受ける自由 JSON 配列。productId + quantity で送る。
function itemsPayload(c: CommittedItem): string {
  return JSON.stringify([{ productId: c.item.id, quantity: 1 }]);
}

// コースを1皿ずつ逐次発注する。前の皿が SERVED になったら次を発注する。
export function useCourseRunner(course: CommittedItem[]): {
  dishes: DishState[];
  allDone: boolean;
} {
  const [dishes, setDishes] = useState<DishState[]>(
    course.map((item, index) => ({ index, item, status: "PENDING" })),
  );
  const channelRef = useRef<EventsChannel | undefined>(undefined);
  // 発注済みの最大 index（重複発注を防ぐ）
  const placedUpto = useRef(-1);

  // orderId → index の対応
  const orderIndex = useRef<Map<string, number>>(new Map());

  async function placeDish(index: number) {
    if (index <= placedUpto.current || index >= course.length) return;
    placedUpto.current = index;
    const res = await client.mutations.placeOrder({
      tableId: TABLE_ID,
      items: itemsPayload(course[index]),
    });
    // GraphQL エラーは throw されず errors に入る
    if (res.errors && res.errors.length > 0) {
      setDishes((prev) => prev.map((d) => (d.index === index ? { ...d, status: "ERROR" } : d)));
      return;
    }
    const orderId = res.data?.id;
    if (orderId) {
      orderIndex.current.set(orderId, index);
      setDishes((prev) =>
        prev.map((d) => (d.index === index ? { ...d, orderId, status: "PLACED" } : d)),
      );
    }
  }

  // 発注済みの皿の最新ステータスを DB から取り込む（真実は DB）。
  async function refreshStatuses() {
    const { data, errors } = await client.models.Order.ordersByTable(
      { tableId: TABLE_ID },
      { sortDirection: "DESC", limit: 50 },
    );
    if (errors && errors.length > 0) return;
    setDishes((prev) =>
      prev.map((d) => {
        if (!d.orderId) return d;
        const order = data.find((o) => o.id === d.orderId);
        if (!order) return d;
        return { ...d, status: order.status as OrderStatus };
      }),
    );
  }

  useEffect(() => {
    let cancelled = false;

    async function start() {
      // 購読を先に張ってから1皿目を発注する（リプレイされないため順序が重要）
      try {
        const ch = await events.connect(`/table/${TABLE_ID}`);
        if (cancelled) {
          ch.close();
          return;
        }
        channelRef.current = ch;
        ch.subscribe({
          next: () => void refreshStatuses(),
          error: () => void 0,
        });
      } catch {
        // 購読できなくても発注は進める（ポーリングはしないが再接続時に拾う）
      }
      await placeDish(0);
    }
    void start();

    return () => {
      cancelled = true;
      channelRef.current?.close();
    };
    // マウント時に1回だけ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // SERVED になった皿の次を発注する。
  useEffect(() => {
    for (const d of dishes) {
      if (d.status === "SERVED") {
        void placeDish(d.index + 1);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dishes]);

  const allDone = dishes.length > 0 && dishes.every((d) => d.status === "SERVED");

  return { dishes, allDone };
}
```

- [ ] **Step 2: 進行表画面を実装**

Create `src/screens/CourseProgress.tsx`:

```tsx
import { useEffect } from "react";
import type { CommittedItem } from "../domain/types";
import { useCourseRunner, type DishState } from "../orders/runner";

const STATUS_LABEL: Record<DishState["status"], string> = {
  PENDING: "待機",
  PLACED: "受付待ち",
  ACCEPTED: "受付済み",
  COOKING: "調理中",
  SERVED: "提供済み",
  ERROR: "エラー（止まっています）",
};

interface Props {
  course: CommittedItem[];
  onAllDone: () => void;
}

export function CourseProgress({ course, onAllDone }: Props) {
  const { dishes, allDone } = useCourseRunner(course);

  useEffect(() => {
    if (allDone) onAllDone();
  }, [allDone, onAllDone]);

  return (
    <div className="screen course-progress" data-testid="course-progress">
      <h1>コース進行中</h1>
      <ol className="dish-list">
        {dishes.map((d) => (
          <li key={d.index} className={`dish status-${d.status}`} data-testid="dish-row">
            <span className="dish-name">{d.item.item.name}</span>
            <span className="dish-status">{STATUS_LABEL[d.status]}</span>
          </li>
        ))}
      </ol>
      <p className="disclaimer">※画像・内容はイメージです</p>
    </div>
  );
}
```

- [ ] **Step 3: 完走画面を実装**

Create `src/screens/Finished.tsx`:

```tsx
import type { CommittedItem } from "../domain/types";

interface Props {
  course: CommittedItem[];
  onReset: () => void;
}

export function Finished({ course, onReset }: Props) {
  const total = course.reduce((s, c) => s + c.item.price, 0);
  return (
    <div className="screen finished" data-testid="finished">
      <h1>コース、完走しました</h1>
      <ol className="dish-list">
        {course.map((c, i) => (
          <li key={i}>
            {c.item.name}（{c.item.price}円）
          </li>
        ))}
      </ol>
      <p className="grand-total">合計 {total}円</p>
      <button type="button" data-testid="reset-button" onClick={onReset}>
        最初から
      </button>
    </div>
  );
}
```

- [ ] **Step 4: 型検査**

Run: `npx tsc --noEmit -p tsconfig.app.json`
Expected: エラーなし。

- [ ] **Step 5: コミット**

```bash
git add src/orders/runner.ts src/screens/CourseProgress.tsx src/screens/Finished.tsx
git commit -m "feat: 逐次発注・進行表・完走画面を追加"
```

---

## Task 15: App 統合とスタイル

**Files:**
- Modify: `src/App.tsx`（全面差し替え）
- Create: `src/app.css`
- Delete: `src/App.css`

> **前提の変更（別セッション b557cf1）:** 認証は廃止済み。Cognito ログインは使わず、ゲスト（未認証 IAM = identityPool）でアクセスする。`src/lib/amplify.ts` の `client` は `generateClient({ authMode: "identityPool" })`、Events は `iam` で設定済み。**したがって App.tsx に `Authenticator` を使わない**（旧テンプレのハーネスも `Authenticator` を外し、そのまま描画する形になっている）。`client.models` / `client.mutations` / `events` は per-call の authMode 指定不要でそのまま使える。

- [ ] **Step 1: App.tsx を差し替える**

Replace entire `src/App.tsx`（`Authenticator` は使わない。`OmakaseApp` を直接描画する）:

```tsx
import { useEffect, useReducer, useState } from "react";
import type { MenuItem } from "./domain/types";
import { loadMenu } from "./menu/catalog";
import { initialSession, sessionReducer } from "./session/reducer";
import { clearSession, loadSession, saveSession } from "./session/storage";
import { SeatSetup } from "./screens/SeatSetup";
import { BudgetSetup } from "./screens/BudgetSetup";
import { SwipeDeck } from "./screens/SwipeDeck";
import { CourseProgress } from "./screens/CourseProgress";
import { Finished } from "./screens/Finished";
import "./app.css";

function OmakaseApp() {
  const [state, dispatch] = useReducer(sessionReducer, undefined, () => {
    const saved = loadSession();
    return saved ?? initialSession();
  });
  const [menu, setMenu] = useState<MenuItem[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [budgetError, setBudgetError] = useState("");

  // メニューをマウント時に取得
  useEffect(() => {
    void (async () => {
      try {
        setMenu(await loadMenu());
      } catch (e) {
        setLoadError(e instanceof Error ? e.message : String(e));
      }
    })();
  }, []);

  // 状態が変わるたびに永続化
  useEffect(() => {
    saveSession(state);
  }, [state]);

  if (loadError !== "") {
    return (
      <div className="screen error-screen">
        <p className="error">メニューの取得に失敗しました: {loadError}</p>
        <button type="button" onClick={() => location.reload()}>
          再読み込み
        </button>
      </div>
    );
  }

  if (menu === null) {
    return <div className="screen">メニューを読み込んでいます…</div>;
  }

  switch (state.phase) {
    case "setup":
      return (
        <SeatSetup
          members={state.members}
          onAddMember={(name, allergens, moods) =>
            dispatch({ type: "ADD_MEMBER", name, allergens, moods })
          }
          onFinish={() => dispatch({ type: "FINISH_SEATING" })}
        />
      );
    case "budget":
      return (
        <>
          {budgetError !== "" && <p className="error">{budgetError}</p>}
          <BudgetSetup
            memberCount={state.members.length}
            menu={menu}
            onConfirm={(perPerson) => dispatch({ type: "SET_BUDGET", perPerson })}
          />
        </>
      );
    case "swipe":
      return (
        <SwipeDeck
          menu={menu}
          members={state.members}
          perPersonBudget={state.perPersonBudget}
          onCourseReady={(course) => dispatch({ type: "SET_COURSE", course })}
          onInsufficient={(required) => {
            setBudgetError(`予算が足りません。合計${required}円以上が必要です`);
            dispatch({ type: "HYDRATE", state: { ...state, phase: "budget" } });
          }}
        />
      );
    case "running":
      return <CourseProgress course={state.course} onAllDone={() => dispatch({ type: "FINISH" })} />;
    case "done":
      return (
        <Finished
          course={state.course}
          onReset={() => {
            clearSession();
            dispatch({ type: "RESET" });
          }}
        />
      );
  }
}

function App() {
  // 認証は廃止済み（ゲストアクセス）。Authenticator を挟まず直接描画する。
  return (
    <main className="omakase-root">
      <OmakaseApp />
    </main>
  );
}

export default App;
```

- [ ] **Step 2: スタイルを作成**

Create `src/app.css`:

```css
.omakase-root {
  max-width: 640px;
  margin: 0 auto;
  padding: 16px;
  font-family: system-ui, sans-serif;
}
.screen {
  display: flex;
  flex-direction: column;
  gap: 16px;
  align-items: stretch;
  text-align: center;
}
.screen h1 {
  font-size: 24px;
}
.tile-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: center;
}
.tile {
  padding: 12px 16px;
  border: 2px solid #ccc;
  border-radius: 12px;
  background: #fff;
  font-size: 16px;
}
.tile.selected {
  border-color: #2a7;
  background: #eafaf1;
}
.disclaimer {
  font-size: 12px;
  color: #888;
}
.error {
  color: #c33;
}

/* スワイプデッキ */
.swipe-deck .deck-header {
  display: flex;
  justify-content: space-between;
  font-size: 14px;
}
.card {
  position: relative;
  border-radius: 16px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.15);
  overflow: hidden;
  background: #fff;
  touch-action: none;
  user-select: none;
}
.card-image {
  width: 100%;
  height: 280px;
  object-fit: cover;
  display: block;
}
.card-image.placeholder {
  display: flex;
  align-items: center;
  justify-content: center;
  background: #f0e6d2;
  font-size: 20px;
}
.card-body {
  padding: 16px;
}
.card-body .price {
  font-size: 20px;
  font-weight: bold;
}
.card-body .reason {
  color: #666;
  font-size: 14px;
}
.stamp {
  position: absolute;
  top: 24px;
  padding: 4px 12px;
  font-size: 28px;
  font-weight: bold;
  border: 4px solid;
  border-radius: 8px;
  opacity: 0.9;
}
.stamp.like {
  right: 24px;
  color: #2a7;
  border-color: #2a7;
  transform: rotate(12deg);
}
.stamp.nope {
  left: 24px;
  color: #c33;
  border-color: #c33;
  transform: rotate(-12deg);
}
.deck-buttons {
  display: flex;
  justify-content: center;
  gap: 24px;
}
.deck-buttons button {
  width: 88px;
  height: 88px;
  border-radius: 50%;
  font-weight: bold;
  font-size: 16px;
  border: 3px solid;
}
.deck-buttons .like {
  color: #2a7;
  border-color: #2a7;
  background: #fff;
}
.deck-buttons .nope {
  color: #c33;
  border-color: #c33;
  background: #fff;
}
.nope-reasons {
  display: flex;
  gap: 8px;
  justify-content: center;
  flex-wrap: wrap;
}

/* 進行表 */
.dish-list {
  list-style: none;
  padding: 0;
  text-align: left;
}
.dish {
  display: flex;
  justify-content: space-between;
  padding: 12px;
  border-bottom: 1px solid #eee;
}
.dish.status-SERVED .dish-name {
  text-decoration: line-through;
  color: #888;
}
.dish.status-COOKING {
  background: #fff8e1;
}
.dish.status-ERROR {
  background: #fdecea;
}
.grand-total {
  font-size: 20px;
  font-weight: bold;
}
```

- [ ] **Step 3: 旧 CSS を削除し main.tsx を確認**

`src/App.css` を削除する。`src/main.tsx` は `App.css` を import していない（`index.css` のみ）ため変更不要。App.tsx 内で `./app.css` を import 済み。

```bash
rm src/App.css
```

- [ ] **Step 4: 型検査とビルド**

Run: `npx tsc --noEmit -p tsconfig.app.json`
Expected: エラーなし（旧 App.tsx の未使用 import 由来のエラーが消えていること）。

Run: `npm run build`
Expected: ビルド成功。

- [ ] **Step 5: 全テスト確認**

Run: `npm test`
Expected: 全 PASS。

- [ ] **Step 6: コミット**

```bash
git add src/App.tsx src/app.css
git rm src/App.css
git commit -m "feat: App をおまかせコースのフェーズルーティングに差し替え"
```

---

## Task 16: 手動での通し確認

**Files:** なし（動作確認のみ）

自動テストは純関数のみ。UI とバックエンド連携は手で確認する。

- [ ] **Step 1: アレルゲンを DB に反映**

sandbox 起動中の別ターミナルで:

Run: `npm run seed`
Expected: `seed_product_exists` / `seed_product_created` のログ。エラーなし。

- [ ] **Step 2: 開発サーバ起動**

Run: `npm run dev`
ブラウザで http://localhost:5173 を開く。認証は廃止済み（ゲストアクセス）のため**ログイン不要**で席作り画面が出る。

- [ ] **Step 3: フェーズ0〜1を通す**

- 「受け取った」→ 名前・アレルゲン・気分を入力 →「入力おわり」で伏せ画面に戻る、を2〜3人ぶん繰り返す
- 「全員そろった」→ 予算画面へ
- 予算を最低（例: 1人100円）にして「予算が足りません」が出ることを確認
- 予算を1000円にして次へ

- [ ] **Step 4: スワイプを確認**

- カードが表示され、写真・料理名・価格・理由が出る
- カードを右へドラッグ → LIKE スタンプ → 離すと確定して次のカードへ
- カードを左へドラッグ → NOPE スタンプ → 理由選択 → 次のカードへ
- LIKE/NOPE ボタンでも同じ操作ができる
- アレルゲンに「小麦」を入れた人がいる場合、パスタ・ピザが出ないことを確認
- 残予算が減り、高いメインを Like すると後段の枠が減ることを確認
- 全枠を消化するとコースが確定して進行画面へ

- [ ] **Step 5: 逐次発注を確認**

- 進行表に1皿目が「受付待ち」で現れる
- 数十秒〜数分で `受付済み → 調理中 → 提供済み` と進む（kitchen-simulator のランダム時間）
- 1皿目が「提供済み」になると2皿目が発注される
- 全皿が「提供済み」になると完走画面へ

> 進捗が出ないときは README「非同期処理がどこで止まったか調べる」に従い CloudWatch Logs を correlationId（= orderId）で追う。

- [ ] **Step 6: リロード耐性を確認**

- スワイプ途中でブラウザをリロード → メンバーと予算が保持され、フェーズが復元されることを確認（スワイプの途中経過はリセットされ、swipe 冒頭からになる。メンバー・予算・確定済みコースは保持される）
- 完走画面で「最初から」→ `localStorage` が消えて席作りに戻る

- [ ] **Step 7: 最終コミット**

```bash
git add -A
git commit -m "chore: おまかせコースの通し確認を完了" --allow-empty
```

---

## Self-Review 結果

**Spec カバレッジ**（設計の各節 → タスク対応）

- 体験フロー フェーズ0〜4 → Task 11, 12, 13, 14
- パート定義と優先度・候補外 → Task 3
- 予算配分（擬似コード） → Task 5
- スワイプ中の再計算（予算内フィルタ） → Task 6（`filterCandidates` の予算条件）+ Task 13（`afterMinPrice` 算出）
- カード選定・スコアリング → Task 6
- 理由の生成 → Task 7
- アレルゲンデータ追加 → Task 10
- ファイル構成 → 全タスクで対応
- データフロー（起動時/スワイプ/逐次発注） → Task 4, 13, 14
- 状態の永続化 → Task 9, 15
- エラー処理（placeOrder errors / 切断再取得 / items パース / DLQ / Product 取得 / 予算不足 / 画像 onError） → Task 14（runner）, Task 12（予算不足）, Task 13（画像 onError）, Task 15（Product 取得エラー画面）
- スワイプUI（左右ドラッグ + ボタン、自前実装） → Task 13
- 商品画像（imageUrl / プレースホルダ） → Task 4, 13
- テスト（9分岐） → Task 5, 6, 8, 9 のテストで対応

**既知の妥協点（実装者へ）**

1. **DLQ 落ちの明示スキップ UI** は runner に status "ERROR" 表示までは入るが、「スキップして次へ進む」ボタンは最小実装では省いた。デモで詰まった場合は「最初から」で回避する。厳密に必要なら CourseProgress に手動スキップボタンを足す（`placeDish(index+1)` を呼ぶ）。
2. **スワイプ途中のリロード復元**はメンバー・予算・確定コースのみ。スワイプの liked/noped 途中経過は永続化しない（SwipeDeck 冒頭からやり直し）。設計の「発注済みの皿は復元、メンバーは復元」の範囲に一致。
3. **エラー行の再試行ボタン**は最小実装では省略。runner が status "ERROR" を表示するに留める。

これらはハッカソンのスコープ上の割り切りで、いずれもデモ進行を止めない。
