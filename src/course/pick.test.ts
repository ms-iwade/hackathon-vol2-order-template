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
    const pool = [
      item({ id: "a", price: 500 }),
      item({ id: "b", price: 500 }),
      item({ id: "c", price: 500 }),
    ];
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
