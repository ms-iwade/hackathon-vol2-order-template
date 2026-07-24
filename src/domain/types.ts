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
