import { describe, expect, test } from "vitest";
import { parseOptions, toMenuItem } from "./catalog";

describe("parseOptions", () => {
  test("JSON文字列をパースする", () => {
    const opts = parseOptions('{"category":"パスタ","spicy":true}');
    expect(opts.category).toBe("パスタ");
    expect(opts.spicy).toBe(true);
  });

  test("二重エンコードされた文字列もパースする", () => {
    const opts = parseOptions('"{\\"category\\":\\"パスタ\\"}"');
    expect(opts.category).toBe("パスタ");
  });

  test("壊れた文字列は空オブジェクト", () => {
    expect(parseOptions("not json")).toEqual({});
  });

  test("null/undefined は空オブジェクト", () => {
    expect(parseOptions(null)).toEqual({});
    expect(parseOptions(undefined)).toEqual({});
  });
});

describe("toMenuItem", () => {
  const base = {
    id: "product-carbonara",
    name: "カルボナーラ",
    price: 500,
    options:
      '{"category":"パスタ","allergens":["小麦","卵","乳"],"imageUrl":"/images/products/product-carbonara.jpg"}',
  };

  test("候補内カテゴリは MenuItem に変換される", () => {
    const item = toMenuItem(base);
    expect(item).not.toBeNull();
    expect(item?.part).toBe("MAIN");
    expect(item?.allergens).toEqual(["小麦", "卵", "乳"]);
    expect(item?.imageUrl).toBe("/images/products/product-carbonara.jpg");
    expect(item?.spicy).toBe(false);
    expect(item?.alcohol).toBe(false);
  });

  test("候補外カテゴリは null（コースに出さない）", () => {
    const item = toMenuItem({
      id: "product-rice",
      name: "ライス",
      price: 150,
      options: '{"category":"ライス"}',
    });
    expect(item).toBeNull();
  });

  test("category が無い商品は null", () => {
    const item = toMenuItem({ id: "x", name: "謎", price: 100, options: "{}" });
    expect(item).toBeNull();
  });

  test("allergens が無ければ空配列", () => {
    const item = toMenuItem({
      id: "product-grilled-potato",
      name: "ポテトのグリル",
      price: 300,
      options: '{"category":"前菜"}',
    });
    expect(item?.allergens).toEqual([]);
    expect(item?.part).toBe("APPETIZER");
  });
});
