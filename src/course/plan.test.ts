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
    // 前菜: 最安200を2枠 → reserved 1000。サラダ150→1150。デザ250→1400。パン150→1550。
    const plan = planBudget({ budget: 3000, memberCount: 2, pools });
    expect(plan.ok).toBe(true);
    if (plan.ok) {
      expect(plan.slots.MAIN).toBe(2);
      expect(plan.slots.APPETIZER).toBe(2);
      expect(plan.slots.SOUP_SALAD).toBe(1);
      // DESSERT 枠は最大2。最安250×2ぶんの予算があるので2枠取れる
      expect(plan.slots.DESSERT).toBe(2);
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
