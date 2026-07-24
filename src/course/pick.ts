import type { MenuItem } from "../domain/types";
import { HEAVY_CATEGORIES } from "../menu/parts";
import { popularityBonus } from "../menu/popularity";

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
  // 同じカテゴリ（ジャンル）が既に確定していたら、重複数に応じて避ける。
  const sameCategoryCount = ctx.likedCategories.filter((c) => c === item.category).length;
  s -= 8 * sameCategoryCount;
  // サイゼリヤ公式の人気メニュー掲載順が高いほど加点（menu/popularity.ts）。
  s += popularityBonus(item.id);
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
