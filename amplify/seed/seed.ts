// Sandbox Seed（`npm run seed` で実行される。docs/specs/distribution.md）。
// シードユーザーを作成し、Product マスタを投入したうえで placeOrder ミューテーション経由で初期注文を投入する。
// 直接 PutItem せず入口 API を通すことで、シード自体が同期パスの背骨の動作確認を兼ねる。
import { readFile } from "node:fs/promises";
import { createAndSignUpUser, signInUser } from "@aws-amplify/seed";
import { Amplify } from "aws-amplify";
import { generateClient } from "aws-amplify/data";
import type { Schema } from "../data/resource";

const outputsUrl = new URL("../../amplify_outputs.json", import.meta.url);
const outputs = JSON.parse(await readFile(outputsUrl, { encoding: "utf8" }));
Amplify.configure(outputs);

const SEED_USER_EMAIL = "seed-user@example.com";
const SEED_USER_PASSWORD = "SeedUser#2026!";
const TABLE_ID = "table-1";

const client = generateClient<Schema>();

async function ensureSeedUserSignedIn(): Promise<void> {
  try {
    await createAndSignUpUser({
      username: SEED_USER_EMAIL,
      password: SEED_USER_PASSWORD,
      signInFlow: "Password",
      signInAfterCreation: true,
      userAttributes: { email: SEED_USER_EMAIL },
    });
    console.log(JSON.stringify({ stage: "seed_user_created", username: SEED_USER_EMAIL }));
  } catch (e) {
    // 既に存在する場合は冪等にサインインへフォールバックする（docs/specs/distribution.md）
    if (e instanceof Error && e.name === "UsernameExistsError") {
      await signInUser({
        username: SEED_USER_EMAIL,
        password: SEED_USER_PASSWORD,
        signInFlow: "Password",
      });
      console.log(JSON.stringify({ stage: "seed_user_signed_in", username: SEED_USER_EMAIL }));
      return;
    }
    throw e;
  }
}

// id 固定で get → 無ければ create（冪等）
async function ensureProduct(
  id: string,
  name: string,
  price: number,
  options?: unknown,
): Promise<void> {
  const existing = await client.models.Product.get({ id }, { authMode: "userPool" });
  if (existing.data) {
    console.log(JSON.stringify({ stage: "seed_product_exists", productId: id }));
    return;
  }
  const res = await client.models.Product.create(
    { id, name, price, options: options !== undefined ? JSON.stringify(options) : undefined },
    { authMode: "userPool" },
  );
  if (res.errors && res.errors.length > 0) {
    throw new Error(res.errors.map((e) => e.message).join("; "));
  }
  console.log(JSON.stringify({ stage: "seed_product_created", productId: id, name }));
}

async function placeSeedOrder(
  items: Array<{ productId: string; quantity: number }>,
): Promise<void> {
  const res = await client.mutations.placeOrder(
    { tableId: TABLE_ID, items: JSON.stringify(items) },
    { authMode: "userPool" },
  );
  // errors は throw されず戻り値に入るため明示チェックする
  if (res.errors && res.errors.length > 0) {
    throw new Error(res.errors.map((e) => e.message).join("; "));
  }
  console.log(
    JSON.stringify({ stage: "seed_order_placed", orderId: res.data?.id, tableId: TABLE_ID }),
  );
}

const PRODUCT_RAMEN_ID = "product-ramen";
const PRODUCT_GYOZA_ID = "product-gyoza";
const PRODUCT_KARAAGE_ID = "product-karaage";
const PRODUCT_BEER_ID = "product-beer";

await ensureSeedUserSignedIn();

await ensureProduct(PRODUCT_RAMEN_ID, "ラーメン", 900);
await ensureProduct(PRODUCT_GYOZA_ID, "餃子", 500);
// options は緩い自由属性の使用例（辛さ指定）
await ensureProduct(PRODUCT_KARAAGE_ID, "唐揚げ", 600, { spicy: true });
await ensureProduct(PRODUCT_BEER_ID, "ビール", 600);

await placeSeedOrder([
  { productId: PRODUCT_RAMEN_ID, quantity: 1 },
  { productId: PRODUCT_GYOZA_ID, quantity: 2 },
]);
