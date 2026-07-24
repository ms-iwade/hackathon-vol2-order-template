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
