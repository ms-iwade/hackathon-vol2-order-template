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

// カードを出す（＝提供する）順序。MAIN が最優先、DESSERT は締めに回す。
export const PART_ORDER: Part[] = ["MAIN", "APPETIZER", "SOUP_SALAD", "BREAD", "DESSERT"];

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
