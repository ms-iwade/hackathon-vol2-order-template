import type { MenuItem } from "../domain/types";

export interface ReasonContext {
  excludedByAllergen: string | null; // 大量除外が効いたアレルゲン名（無ければ null）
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
  if (ctx.excludedByAllergen !== null) {
    return `${ctx.excludedByAllergen}が苦手な方がいるので、これを`;
  }
  if (ctx.remaining < 600) {
    return `残り${ctx.remaining}円。ここは抑えめに`;
  }
  return PART_NUDGE[item.part] ?? "これはどうでしょう";
}
