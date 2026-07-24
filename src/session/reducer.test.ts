import { describe, expect, test } from "vitest";
import type { CommittedItem, MenuItem } from "../domain/types";
import { initialSession, sessionReducer } from "./reducer";

function committed(id: string): CommittedItem {
  const item: MenuItem = {
    id,
    name: id,
    price: 500,
    category: "パスタ",
    part: "MAIN",
    spicy: false,
    alcohol: false,
    allergens: [],
  };
  return { item, part: "MAIN" };
}

describe("sessionReducer", () => {
  test("初期はフェーズ setup", () => {
    expect(initialSession().phase).toBe("setup");
  });

  test("ADD_MEMBER でメンバーが増える", () => {
    const s = sessionReducer(initialSession(), {
      type: "ADD_MEMBER",
      name: "たろう",
      allergens: ["小麦"],
      moods: ["spicy"],
    });
    expect(s.members).toHaveLength(1);
    expect(s.members[0].name).toBe("たろう");
    expect(s.members[0].id).not.toBe("");
  });

  test("FINISH_SEATING: メンバー0人なら setup のまま", () => {
    const s = sessionReducer(initialSession(), { type: "FINISH_SEATING" });
    expect(s.phase).toBe("setup");
  });

  test("FINISH_SEATING: 1人以上で budget へ", () => {
    let s = sessionReducer(initialSession(), {
      type: "ADD_MEMBER",
      name: "たろう",
      allergens: [],
      moods: [],
    });
    s = sessionReducer(s, { type: "FINISH_SEATING" });
    expect(s.phase).toBe("budget");
  });

  test("SET_BUDGET で swipe へ", () => {
    let s = sessionReducer(initialSession(), {
      type: "ADD_MEMBER",
      name: "t",
      allergens: [],
      moods: [],
    });
    s = sessionReducer(s, { type: "FINISH_SEATING" });
    s = sessionReducer(s, { type: "SET_BUDGET", perPerson: 1000 });
    expect(s.phase).toBe("swipe");
    expect(s.perPersonBudget).toBe(1000);
  });

  test("SET_COURSE で running へ", () => {
    const s = sessionReducer(
      { ...initialSession(), phase: "swipe" },
      { type: "SET_COURSE", course: [committed("m1")] },
    );
    expect(s.phase).toBe("running");
    expect(s.course).toHaveLength(1);
  });

  test("FINISH で done へ", () => {
    const s = sessionReducer({ ...initialSession(), phase: "running" }, { type: "FINISH" });
    expect(s.phase).toBe("done");
  });

  test("RESET で初期に戻る", () => {
    const s = sessionReducer({ ...initialSession(), phase: "done" }, { type: "RESET" });
    expect(s.phase).toBe("setup");
    expect(s.members).toHaveLength(0);
  });

  test("HYDRATE で状態を丸ごと復元", () => {
    const saved = { ...initialSession(), phase: "budget" as const, perPersonBudget: 800 };
    const s = sessionReducer(initialSession(), { type: "HYDRATE", state: saved });
    expect(s.phase).toBe("budget");
    expect(s.perPersonBudget).toBe(800);
  });
});
