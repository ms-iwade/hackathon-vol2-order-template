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
  test("アレルゲンで大量除外が効いたら言及する", () => {
    const r = buildReason(item({ id: "x", part: "APPETIZER" }), {
      excludedByAllergen: "小麦",
      remaining: 3000,
    });
    expect(r).toContain("小麦");
  });

  test("残予算が少ないと抑えめの一言", () => {
    const r = buildReason(item({ id: "x", part: "APPETIZER" }), {
      excludedByAllergen: null,
      remaining: 400,
    });
    expect(r).toContain("400");
  });

  test("何も特筆が無くてもパートに応じた一言を返す", () => {
    const r = buildReason(item({ id: "x", part: "DESSERT" }), {
      excludedByAllergen: null,
      remaining: 3000,
    });
    expect(r.length).toBeGreaterThan(0);
  });
});
