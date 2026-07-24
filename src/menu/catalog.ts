import { client } from "../lib/amplify";
import type { MenuItem } from "../domain/types";
import { categoryToPart } from "./parts";

// Product.options（a.json()）は文字列で届く。二重エンコードにも耐える
// （src/App.tsx の既存ガードと同じ方針）。
interface RawOptions {
  category?: string;
  imageUrl?: string;
  spicy?: boolean;
  alcohol?: boolean;
  allergens?: string[];
}

export function parseOptions(raw: unknown): RawOptions {
  let value: unknown = raw;
  for (let i = 0; i < 2 && typeof value === "string"; i++) {
    try {
      value = JSON.parse(value);
    } catch {
      return {};
    }
  }
  return typeof value === "object" && value !== null ? (value as RawOptions) : {};
}

// list() の1商品の最小形。client の返す型に構造的に一致する。
interface RawProduct {
  id: string;
  name: string;
  price: number;
  options?: unknown;
}

// 候補外カテゴリ・category 欠落は null（コースに出さない）。
export function toMenuItem(product: RawProduct): MenuItem | null {
  const opts = parseOptions(product.options);
  if (opts.category === undefined) return null;
  const part = categoryToPart(opts.category);
  if (part === null) return null;
  return {
    id: product.id,
    name: product.name,
    price: product.price,
    category: opts.category,
    part,
    spicy: opts.spicy === true,
    alcohol: opts.alcohol === true,
    allergens: Array.isArray(opts.allergens) ? opts.allergens : [],
    imageUrl: typeof opts.imageUrl === "string" ? opts.imageUrl : undefined,
  };
}

// 全商品を取得し、候補内のみ MenuItem 化して返す。
// 97品は1ページに収まるが nextToken ループは念のため回す。
export async function loadMenu(): Promise<MenuItem[]> {
  const items: MenuItem[] = [];
  let nextToken: string | undefined;
  do {
    const {
      data,
      errors,
      nextToken: nt,
    } = await client.models.Product.list({ limit: 200, nextToken });
    if (errors && errors.length > 0) {
      throw new Error(errors.map((e) => e.message).join("; "));
    }
    for (const p of data) {
      const item = toMenuItem(p as unknown as RawProduct);
      if (item !== null) items.push(item);
    }
    nextToken = nt ?? undefined;
  } while (nextToken);
  return items;
}
