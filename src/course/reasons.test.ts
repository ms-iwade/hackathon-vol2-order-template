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
