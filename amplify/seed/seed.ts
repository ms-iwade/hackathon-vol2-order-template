// Sandbox Seed（`npm run seed` で実行される。docs/specs/distribution.md）。
// Product マスタを投入したうえで placeOrder ミューテーション経由で初期注文を投入する。
// 直接 PutItem せず入口 API を通すことで、シード自体が同期パスの背骨の動作確認を兼ねる。
//
// デモ用にログイン不要のため、サインインせずゲスト（未認証 IAM = identityPool）で書き込む。
// Product マスタは PRODUCTS 定義を正とする宣言的な同期（upsert + 定義から消えた商品は削除）。
// 再実行すればメニュー改定がそのまま DB に反映される。
import { readFile } from "node:fs/promises";
import { Amplify } from "aws-amplify";
import { generateClient } from "aws-amplify/data";
import type { Schema } from "../data/resource";

const outputsUrl = new URL("../../amplify_outputs.json", import.meta.url);
const outputs = JSON.parse(await readFile(outputsUrl, { encoding: "utf8" }));
Amplify.configure(outputs);

const TABLE_ID = "table-1";

// ログイン不要のためゲスト認証で全操作する
const AUTH_MODE = "identityPool" as const;

const client = generateClient<Schema>();

type SeedProduct = {
  id: string;
  /** メニューブック掲載の商品番号 */
  menuNo: string;
  name: string;
  /** 税込価格 */
  price: number;
  category: string;
  spicy?: boolean;
  alcohol?: boolean;
  /** アレルゲン（参考値。公式アレルゲン表を元にした概算で、実際の対応は店舗確認前提） */
  allergens?: string[];
};

// 商品写真は public/images/products/<id>.jpg に配置（サイゼリヤ公式メニューブックより）
const imageUrl = (id: string) => `/images/products/${id}.jpg`;

// サイゼリヤ グランドメニュー（2026年6月改定版）。価格はすべて税込。
const PRODUCTS: SeedProduct[] = [
  // 前菜
  { id: "product-spicy-chicken", menuNo: "1401", name: "辛味チキン", price: 300, category: "前菜", spicy: true, allergens: ["小麦", "大豆", "鶏肉"] },
  { id: "product-escargot", menuNo: "1405", name: "エスカルゴのオーブン焼き", price: 400, category: "前菜", allergens: ["小麦", "乳"] },
  { id: "product-mussels-garlic", menuNo: "1410", name: "ムール貝のガーリック焼き", price: 400, category: "前菜", allergens: ["小麦", "乳"] },
  { id: "product-chorizo", menuNo: "1407", name: "チョリソー", price: 400, category: "前菜", spicy: true, allergens: ["豚肉", "大豆"] },
  { id: "product-popcorn-shrimp", menuNo: "1404", name: "ポップコーンシュリンプ", price: 300, category: "前菜", allergens: ["えび", "小麦", "卵", "大豆"] },
  { id: "product-arrosticini", menuNo: "1402", name: "アロスティチーニ", price: 400, category: "前菜", allergens: [] },
  { id: "product-arrosticini-w", menuNo: "1452", name: "アロスティチーニ Wサイズ", price: 800, category: "前菜", allergens: [] },
  { id: "product-spinach-saute", menuNo: "1403", name: "ほうれん草のソテー", price: 200, category: "前菜", allergens: ["乳"] },
  { id: "product-grilled-potato", menuNo: "1416", name: "ポテトのグリル", price: 300, category: "前菜", allergens: [] },
  { id: "product-green-pea-salad", menuNo: "1425", name: "柔らか青豆の温サラダ", price: 200, category: "前菜", allergens: [] },
  { id: "product-carrot-rapee", menuNo: "1413", name: "キャロットラペ", price: 200, category: "前菜", allergens: [] },

  // ワインのおつまみに
  { id: "product-prosciutto-mozzarella", menuNo: "1423", name: "生ハムとバッファローモッツァレラの盛合せ", price: 500, category: "おつまみ", allergens: ["乳", "豚肉"] },
  { id: "product-prosciutto", menuNo: "1422", name: "生ハム", price: 320, category: "おつまみ", allergens: ["豚肉"] },
  { id: "product-caprese", menuNo: "1417", name: "バッファローモッツァレラのカプレーゼ", price: 430, category: "おつまみ", allergens: ["乳"] },
  { id: "product-steamed-chicken", menuNo: "1408", name: "蒸し鶏の香味ソース", price: 280, category: "おつまみ", allergens: ["鶏肉", "大豆", "ごま"] },
  { id: "product-shrimp-cocktail", menuNo: "1406", name: "小エビのカクテル", price: 280, category: "おつまみ", allergens: ["えび"] },

  // サラダ
  { id: "product-shrimp-salad", menuNo: "1202", name: "小エビのサラダ", price: 350, category: "サラダ", allergens: ["えび", "卵"] },
  { id: "product-chicken-salad", menuNo: "1209", name: "チキンのサラダ", price: 350, category: "サラダ", allergens: ["鶏肉", "卵"] },
  { id: "product-wakame-salad", menuNo: "1205", name: "わかめのサラダ", price: 350, category: "サラダ", allergens: ["大豆", "ごま"] },

  // スープ
  { id: "product-onion-zuppa", menuNo: "1307", name: "たまねぎのズッパ", price: 300, category: "スープ", allergens: ["小麦", "乳", "牛肉"] },
  { id: "product-corn-cream-soup", menuNo: "1301", name: "コーンクリームスープ", price: 150, category: "スープ", allergens: ["乳"] },
  { id: "product-minestrone", menuNo: "1305", name: "田舎風ミネストローネ", price: 300, category: "スープ", allergens: ["大豆"] },
  { id: "product-pumpkin-soup-cold", menuNo: "1302", name: "冷たいパンプキンスープ", price: 180, category: "スープ", allergens: ["乳"] },

  // 焼きたてパン
  { id: "product-focaccia", menuNo: "3110", name: "フォッカチオ", price: 150, category: "焼きたてパン", allergens: ["小麦"] },
  { id: "product-focaccia-garlic", menuNo: "3111", name: "ガーリックフォッカチオ", price: 200, category: "焼きたてパン", allergens: ["小麦"] },
  { id: "product-focaccia-tarako", menuNo: "3113", name: "タラコフォッカチオ", price: 250, category: "焼きたてパン", allergens: ["小麦", "乳"] },
  { id: "product-focaccia-cheese", menuNo: "3114", name: "チーズフォッカチオ", price: 250, category: "焼きたてパン", allergens: ["小麦", "乳"] },
  { id: "product-focaccia-cinnamon", menuNo: "3112", name: "シナモンフォッカチオ", price: 200, category: "焼きたてパン", allergens: ["小麦"] },

  // ピザ
  { id: "product-pizza-margherita", menuNo: "2203", name: "バッファローモッツァレラのマルゲリータピザ", price: 400, category: "ピザ", allergens: ["小麦", "乳"] },
  { id: "product-pizza-sausage", menuNo: "2208", name: "ソーセージピザ", price: 400, category: "ピザ", allergens: ["小麦", "乳", "豚肉"] },
  { id: "product-pizza-corn", menuNo: "2206", name: "たっぷりコーンのピザ", price: 400, category: "ピザ", allergens: ["小麦", "乳"] },
  { id: "product-pizza-vegetable-mushroom", menuNo: "2204", name: "野菜ときのこのピザ", price: 400, category: "ピザ", allergens: ["小麦", "乳"] },

  // ドリア＆グラタン
  { id: "product-milano-doria", menuNo: "2101", name: "ミラノ風ドリア", price: 300, category: "ドリア＆グラタン", allergens: ["小麦", "乳", "牛肉"] },
  { id: "product-milano-doria-egg", menuNo: "2103", name: "半熟卵のミラノ風ドリア", price: 350, category: "ドリア＆グラタン", allergens: ["小麦", "乳", "卵", "牛肉"] },
  { id: "product-milano-doria-cheese", menuNo: "2108", name: "焼チーズ ミラノ風ドリア", price: 350, category: "ドリア＆グラタン", allergens: ["小麦", "乳", "牛肉"] },
  { id: "product-tarako-shrimp-doria", menuNo: "2110", name: "タラコとポップコーンシュリンプのドリア", price: 400, category: "ドリア＆グラタン", allergens: ["小麦", "乳", "えび", "卵"] },
  { id: "product-shrimp-tarako-gratin", menuNo: "2115", name: "ポップコーンシュリンプとタラコのクリームグラタン", price: 430, category: "ドリア＆グラタン", allergens: ["小麦", "乳", "えび", "卵"] },

  // パスタ
  { id: "product-tarako-sicily", menuNo: "2301", name: "タラコソースシシリー風", price: 400, category: "パスタ", allergens: ["小麦", "乳"] },
  { id: "product-carbonara", menuNo: "2305", name: "カルボナーラ", price: 500, category: "パスタ", allergens: ["小麦", "乳", "卵", "豚肉"] },
  { id: "product-carbonara-egg", menuNo: "2318", name: "半熟卵のカルボナーラ", price: 550, category: "パスタ", allergens: ["小麦", "乳", "卵", "豚肉"] },
  { id: "product-parma-spaghetti", menuNo: "2304", name: "パルマ風スパゲッティ", price: 400, category: "パスタ", allergens: ["小麦", "乳", "豚肉"] },
  { id: "product-shrimp-tarako-pasta", menuNo: "2320", name: "小エビのタラコソース", price: 540, category: "パスタ", allergens: ["小麦", "えび", "乳"] },
  { id: "product-mushroom-spinach-cream", menuNo: "2321", name: "きのことほうれん草のクリームスパゲッティ", price: 600, category: "パスタ", allergens: ["小麦", "乳"] },
  { id: "product-sepia-sauce", menuNo: "2328", name: "イカの墨入りセピアソース", price: 500, category: "パスタ", allergens: ["小麦", "いか"] },
  { id: "product-meat-sauce-bologna", menuNo: "2306", name: "ミートソースボロニア風", price: 400, category: "パスタ", allergens: ["小麦", "牛肉", "豚肉"] },
  { id: "product-meat-sauce-bologna-egg", menuNo: "2316", name: "半熟卵のミートソースボロニア風", price: 450, category: "パスタ", allergens: ["小麦", "卵", "牛肉", "豚肉"] },
  { id: "product-vongole-soup", menuNo: "2310", name: "スープ入り塩味ボンゴレ", price: 500, category: "パスタ", allergens: ["小麦"] },
  { id: "product-peperoncino", menuNo: "2303", name: "ペペロンチーノ", price: 300, category: "パスタ", spicy: true, allergens: ["小麦"] },
  { id: "product-peperoncino-egg", menuNo: "2317", name: "半熟卵のペペロンチーノ", price: 350, category: "パスタ", spicy: true, allergens: ["小麦", "卵"] },
  { id: "product-penne-arrabbiata", menuNo: "2325", name: "ペンネアラビアータ", price: 430, category: "パスタ", spicy: true, allergens: ["小麦"] },

  // トッピング
  { id: "product-topping-soft-egg", menuNo: "4301", name: "トッピング半熟卵", price: 50, category: "トッピング", allergens: ["卵"] },
  { id: "product-topping-cheese", menuNo: "4307", name: "トッピング粉チーズ", price: 100, category: "トッピング", allergens: ["乳"] },
  { id: "product-topping-vegetable-sauce", menuNo: "4304", name: "トッピング野菜ソース", price: 100, category: "トッピング", allergens: [] },

  // 肉料理
  { id: "product-mixed-grill", menuNo: "2418", name: "ミックスグリル", price: 650, category: "肉料理", allergens: ["小麦", "乳", "卵", "鶏肉", "豚肉", "牛肉"] },
  { id: "product-hamburg-steak", menuNo: "2406", name: "ハンバーグステーキ", price: 400, category: "肉料理", allergens: ["小麦", "乳", "卵", "牛肉", "豚肉"] },
  { id: "product-hamburg-italian", menuNo: "2403", name: "イタリアンハンバーグ", price: 500, category: "肉料理", allergens: ["小麦", "乳", "卵", "牛肉", "豚肉"] },
  { id: "product-hamburg-diavola", menuNo: "2407", name: "ディアボラ風ハンバーグ", price: 500, category: "肉料理", allergens: ["小麦", "乳", "卵", "牛肉", "豚肉"] },
  // ステーキは店舗によりビーフ／ラムのいずれかの取り扱い
  { id: "product-beef-steak", menuNo: "2419", name: "ビーフステーキ", price: 1090, category: "肉料理", allergens: ["牛肉"] },
  { id: "product-lamb-rump-steak", menuNo: "2417", name: "ラム(仔羊)のランプステーキ", price: 1090, category: "肉料理", allergens: [] },
  { id: "product-chicken-diavola", menuNo: "2402", name: "若鶏のディアボラ風", price: 500, category: "肉料理", allergens: ["鶏肉"] },
  { id: "product-chicken-cheese-grill", menuNo: "2404", name: "柔らかチキンのチーズ焼き", price: 500, category: "肉料理", allergens: ["鶏肉", "乳"] },

  // ライス
  { id: "product-rice-small", menuNo: "3103", name: "スモールライス", price: 100, category: "ライス", allergens: [] },
  { id: "product-rice", menuNo: "3101", name: "ライス", price: 150, category: "ライス", allergens: [] },
  { id: "product-rice-large", menuNo: "3102", name: "ラージライス", price: 200, category: "ライス", allergens: [] },

  // デザート
  { id: "product-italian-pudding", menuNo: "3206", name: "イタリアンプリン", price: 250, category: "デザート", allergens: ["卵", "乳"] },
  { id: "product-milk-gelato", menuNo: "3205", name: "ミルクジェラート", price: 250, category: "デザート", allergens: ["乳"] },
  { id: "product-tiramisu-classico", menuNo: "3201", name: "ティラミス クラシコ", price: 300, category: "デザート", allergens: ["小麦", "卵", "乳"] },
  { id: "product-chocolate-cake", menuNo: "3207", name: "チョコレートケーキ", price: 300, category: "デザート", allergens: ["小麦", "卵", "乳", "大豆"] },
  { id: "product-truffe-ice-cream", menuNo: "3213", name: "トリフアイスクリーム", price: 350, category: "デザート", allergens: ["乳", "大豆"] },
  { id: "product-coffee-jelly-gelato", menuNo: "3215", name: "コーヒーゼリー＆ミルクジェラート", price: 350, category: "デザート", allergens: ["乳"] },
  { id: "product-gelato-cinnamon-focaccia", menuNo: "3214", name: "ジェラート＆シナモンフォッカチオ", price: 450, category: "デザート", allergens: ["小麦", "乳"] },
  { id: "product-chocolate-cake-gelato", menuNo: "3216", name: "チョコレートケーキ＆ミルクジェラート", price: 500, category: "デザート", allergens: ["小麦", "卵", "乳", "大豆"] },
  { id: "product-pudding-tiramisu-set", menuNo: "3212", name: "プリンとティラミス クラシコの盛合せ", price: 500, category: "デザート", allergens: ["小麦", "卵", "乳"] },

  // ドリンクバー
  { id: "product-drink-bar-kids", menuNo: "5102", name: "キッズドリンクバー", price: 100, category: "ドリンクバー", allergens: [] },
  { id: "product-drink-bar-set", menuNo: "5101", name: "セットドリンクバー", price: 200, category: "ドリンクバー", allergens: [] },
  { id: "product-drink-bar", menuNo: "5103", name: "ドリンクバー 単品", price: 300, category: "ドリンクバー", allergens: [] },

  // アルコール
  { id: "product-beer-draft", menuNo: "3301", name: "生ビール ジョッキ", price: 400, category: "アルコール", alcohol: true, allergens: ["小麦"] },
  { id: "product-beer-glass", menuNo: "3302", name: "グラスビール", price: 280, category: "アルコール", alcohol: true, allergens: ["小麦"] },
  { id: "product-beer-nonalcoholic", menuNo: "3303", name: "アサヒ ドライゼロ", price: 250, category: "アルコール", alcohol: false, allergens: ["小麦"] },
  { id: "product-hyoketsu-lemon", menuNo: "3304", name: "キリン 氷結 シチリア産レモン", price: 350, category: "アルコール", alcohol: true, allergens: [] },
  { id: "product-grappa", menuNo: "3306", name: "グラッパ 30ml", price: 300, category: "アルコール", alcohol: true, allergens: [] },

  // ワイン
  { id: "product-glass-wine-white", menuNo: "3402", name: "グラスワイン 白 120ml", price: 100, category: "ワイン", alcohol: true, allergens: [] },
  { id: "product-glass-wine-red", menuNo: "3401", name: "グラスワイン 赤 120ml", price: 100, category: "ワイン", alcohol: true, allergens: [] },
  { id: "product-decanter-small-white", menuNo: "3404", name: "デカンタ小 白 250ml", price: 200, category: "ワイン", alcohol: true, allergens: [] },
  { id: "product-decanter-small-red", menuNo: "3403", name: "デカンタ小 赤 250ml", price: 200, category: "ワイン", alcohol: true, allergens: [] },
  { id: "product-decanter-large-white", menuNo: "3406", name: "デカンタ大 白 500ml", price: 400, category: "ワイン", alcohol: true, allergens: [] },
  { id: "product-decanter-large-red", menuNo: "3405", name: "デカンタ大 赤 500ml", price: 400, category: "ワイン", alcohol: true, allergens: [] },
  { id: "product-magnum-white", menuNo: "3408", name: "マグナム 白 1500ml", price: 1100, category: "ワイン", alcohol: true, allergens: [] },
  { id: "product-magnum-red", menuNo: "3407", name: "マグナム 赤 1500ml", price: 1100, category: "ワイン", alcohol: true, allergens: [] },
  { id: "product-don-raffaello", menuNo: "3413", name: "ドンラファエロ", price: 1100, category: "ワイン", alcohol: true, allergens: [] },
  { id: "product-lambrusco-rose", menuNo: "3412", name: "ランブルスコロゼ", price: 1100, category: "ワイン", alcohol: true, allergens: [] },
  { id: "product-lambrusco-secco", menuNo: "3414", name: "ランブルスコセッコ", price: 1100, category: "ワイン", alcohol: true, allergens: [] },
  { id: "product-verdicchio", menuNo: "3415", name: "ベルデッキオ", price: 1100, category: "ワイン", alcohol: true, allergens: [] },
  { id: "product-chianti", menuNo: "3416", name: "キャンティ", price: 1100, category: "ワイン", alcohol: true, allergens: [] },
  { id: "product-chianti-rufina", menuNo: "3419", name: "キャンティ ルフィナ", price: 2200, category: "ワイン", alcohol: true, allergens: [] },

  // 物販
  { id: "product-dressing-500ml", menuNo: "5305", name: "サイゼリヤドレッシング(500ml)", price: 500, category: "物販", allergens: ["卵"] },
  { id: "product-olive-oil-500ml", menuNo: "5306", name: "エクストラ・バージン・オリーブオイル(500ml)", price: 1200, category: "物販", allergens: [] },
];

// errors は throw されず戻り値に入るため明示チェックする
function assertNoErrors(res: { errors?: Array<{ message: string }> | null }): void {
  if (res.errors && res.errors.length > 0) {
    throw new Error(res.errors.map((e) => e.message).join("; "));
  }
}

// 1ページ取得。nextToken を引数として受けることで list() の戻り値との型推論の循環を避ける
async function fetchProductPage(
  token: string | undefined,
): Promise<{ items: Array<{ id: string }>; nextToken: string | undefined }> {
  const res = await client.models.Product.list({
    limit: 200,
    nextToken: token,
    authMode: AUTH_MODE,
  });
  assertNoErrors(res);
  return { items: res.data ?? [], nextToken: res.nextToken ?? undefined };
}

// マスタ全件をページングして取得する（既定 limit は 100 のため nextToken を辿る）
async function listAllProducts(): Promise<Array<{ id: string }>> {
  const all: Array<{ id: string }> = [];
  let token: string | undefined = undefined;
  do {
    const page = await fetchProductPage(token);
    all.push(...page.items);
    token = page.nextToken;
  } while (token);
  return all;
}

// PRODUCTS を正として DB を一致させる（upsert → 定義外を削除）
async function syncProducts(): Promise<void> {
  const existing = await listAllProducts();
  const existingIds = new Set(existing.map((p) => p.id));
  const desiredIds = new Set(PRODUCTS.map((p) => p.id));

  for (const stale of existing) {
    if (desiredIds.has(stale.id)) continue;
    const res = await client.models.Product.delete({ id: stale.id }, { authMode: AUTH_MODE });
    assertNoErrors(res);
    console.log(JSON.stringify({ stage: "seed_product_deleted", productId: stale.id }));
  }

  for (const p of PRODUCTS) {
    const input = {
      id: p.id,
      name: p.name,
      price: p.price,
      options: JSON.stringify({
        category: p.category,
        menuNo: p.menuNo,
        imageUrl: imageUrl(p.id),
        ...(p.spicy !== undefined ? { spicy: p.spicy } : {}),
        ...(p.alcohol !== undefined ? { alcohol: p.alcohol } : {}),
        allergens: p.allergens ?? [],
      }),
    };
    const res = existingIds.has(p.id)
      ? await client.models.Product.update(input, { authMode: AUTH_MODE })
      : await client.models.Product.create(input, { authMode: AUTH_MODE });
    assertNoErrors(res);
    console.log(
      JSON.stringify({
        stage: existingIds.has(p.id) ? "seed_product_updated" : "seed_product_created",
        productId: p.id,
        name: p.name,
      }),
    );
  }

  console.log(JSON.stringify({ stage: "seed_products_synced", count: PRODUCTS.length }));
}

async function placeSeedOrder(
  items: Array<{ productId: string; quantity: number }>,
): Promise<void> {
  const res = await client.mutations.placeOrder(
    { tableId: TABLE_ID, items: JSON.stringify(items) },
    { authMode: AUTH_MODE },
  );
  assertNoErrors(res);
  console.log(
    JSON.stringify({ stage: "seed_order_placed", orderId: res.data?.id, tableId: TABLE_ID }),
  );
}

await syncProducts();

await placeSeedOrder([
  { productId: "product-milano-doria", quantity: 1 },
  { productId: "product-spicy-chicken", quantity: 2 },
]);
