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
