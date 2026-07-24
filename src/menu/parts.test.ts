import { describe, expect, test } from "vitest";
import {
  HEAVY_CATEGORIES,
  PART_MAX_SLOTS,
  PART_ORDER,
  categoryToPart,
} from "./parts";

describe("categoryToPart", () => {
  test("メイン系カテゴリは MAIN", () => {
    expect(categoryToPart("パスタ")).toBe("MAIN");
    expect(categoryToPart("ハンバーグ")).toBe("MAIN");
    expect(categoryToPart("ピザ")).toBe("MAIN");
    expect(categoryToPart("ドリア＆グラタン")).toBe("MAIN");
    expect(categoryToPart("チキン＆ステーキ")).toBe("MAIN");
  });

  test("前菜・おつまみは APPETIZER", () => {
    expect(categoryToPart("前菜")).toBe("APPETIZER");
    expect(categoryToPart("おつまみ")).toBe("APPETIZER");
  });

  test("サラダ・スープは SOUP_SALAD", () => {
    expect(categoryToPart("サラダ")).toBe("SOUP_SALAD");
    expect(categoryToPart("スープ")).toBe("SOUP_SALAD");
  });

  test("デザートは DESSERT、焼きたてパンは BREAD", () => {
    expect(categoryToPart("デザート")).toBe("DESSERT");
    expect(categoryToPart("焼きたてパン")).toBe("BREAD");
  });

  test("候補外カテゴリは null", () => {
    expect(categoryToPart("ライス")).toBeNull();
    expect(categoryToPart("トッピング")).toBeNull();
    expect(categoryToPart("ドリンクバー")).toBeNull();
    expect(categoryToPart("アルコール")).toBeNull();
    expect(categoryToPart("ワイン")).toBeNull();
    expect(categoryToPart("物販")).toBeNull();
  });

  test("未知カテゴリは null", () => {
    expect(categoryToPart("宇宙食")).toBeNull();
  });
});

describe("定数", () => {
  test("PART_ORDER は MAIN が先頭", () => {
    expect(PART_ORDER[0]).toBe("MAIN");
  });

  test("重い系は3カテゴリ", () => {
    expect(HEAVY_CATEGORIES.has("ハンバーグ")).toBe(true);
    expect(HEAVY_CATEGORIES.has("チキン＆ステーキ")).toBe(true);
    expect(HEAVY_CATEGORIES.has("ドリア＆グラタン")).toBe(true);
    expect(HEAVY_CATEGORIES.has("パスタ")).toBe(false);
  });

  test("シェアパートの最大枠数", () => {
    expect(PART_MAX_SLOTS.APPETIZER).toBe(2);
    expect(PART_MAX_SLOTS.SOUP_SALAD).toBe(1);
    expect(PART_MAX_SLOTS.DESSERT).toBe(2);
    expect(PART_MAX_SLOTS.BREAD).toBe(1);
  });
});
