// サイゼリヤ公式サイトの人気メニュー掲載順（https://www.saizeriya.co.jp/menu-popular/ より、
// 上位掲載順 = 人気順として採用）。商品IDは amplify/seed/seed.ts の id と対応。
// 掲載されていない商品は無印（ボーナス0）。
const POPULAR_ITEM_IDS: string[] = [
  "product-milano-doria", // 1位 ミラノ風ドリア
  "product-shrimp-salad", // 2位 小エビのサラダ
  "product-spicy-chicken", // 3位 辛味チキン
  "product-pizza-margherita", // 4位 バッファローモッツァレラのマルゲリータピザ
  "product-chicken-diavola", // 5位 若鶏のディアボラ風
  "product-onion-zuppa", // 6位 たまねぎのズッパ
  "product-tarako-sicily", // 7位 タラコソースシシリー風
  "product-hamburg-steak", // 8位 ハンバーグステーキ
  "product-spinach-saute", // 9位 ほうれん草のソテー
  "product-peperoncino", // 10位 ペペロンチーノ
  "product-italian-pudding", // 11位 イタリアンプリン
  "product-drink-bar-set", // 12位 セットドリンクバー（コース対象外カテゴリだが掲載順は保持）
];

const POPULARITY_RANK: Record<string, number> = Object.fromEntries(
  POPULAR_ITEM_IDS.map((id, i) => [id, i + 1]),
);

// 1位が最大、掲載順位が下がるほど小さくなる加点。掲載外は0。
export function popularityBonus(itemId: string): number {
  const rank = POPULARITY_RANK[itemId];
  if (rank === undefined) return 0;
  return POPULAR_ITEM_IDS.length + 1 - rank;
}
