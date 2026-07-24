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
    expect(initialSession().headcount).toBe(0);
  });

  test("SET_PARTY: 人数0以下なら setup のまま", () => {
    const s = sessionReducer(initialSession(), {
      type: "SET_PARTY",
      headcount: 0,
      allergens: [],
      moods: [],
    });
    expect(s.phase).toBe("setup");
  });

  test("SET_PARTY: 1人以上で budget へ、人数と条件を保存", () => {
    const s = sessionReducer(initialSession(), {
      type: "SET_PARTY",
      headcount: 4,
      allergens: ["小麦"],
      moods: ["spicy"],
    });
    expect(s.phase).toBe("budget");
    expect(s.headcount).toBe(4);
    expect(s.allergens).toEqual(["小麦"]);
    expect(s.moods).toEqual(["spicy"]);
  });

  test("SET_BUDGET で swipe へ", () => {
    let s = sessionReducer(initialSession(), {
      type: "SET_PARTY",
      headcount: 2,
      allergens: [],
      moods: [],
    });
    s = sessionReducer(s, { type: "SET_BUDGET", perPerson: 1000 });
    expect(s.phase).toBe("swipe");
    expect(s.perPersonBudget).toBe(1000);
  });

  test("SET_COURSE で ready へ", () => {
    const s = sessionReducer(
      { ...initialSession(), phase: "swipe" },
      { type: "SET_COURSE", course: [committed("m1")] },
    );
    expect(s.phase).toBe("ready");
    expect(s.course).toHaveLength(1);
  });

  test("CONFIRM_COURSE で running へ", () => {
    const s = sessionReducer(
      { ...initialSession(), phase: "ready", course: [committed("m1")] },
      { type: "CONFIRM_COURSE" },
    );
    expect(s.phase).toBe("running");
  });

  test("RETRY_SWIPE で swipe に戻り course がクリアされる", () => {
    const s = sessionReducer(
      { ...initialSession(), phase: "ready", course: [committed("m1")] },
      { type: "RETRY_SWIPE" },
    );
    expect(s.phase).toBe("swipe");
    expect(s.course).toHaveLength(0);
  });

  test("FINISH で done へ", () => {
    const s = sessionReducer({ ...initialSession(), phase: "running" }, { type: "FINISH" });
    expect(s.phase).toBe("done");
  });

  test("RESET で初期に戻る", () => {
    const s = sessionReducer(
      { ...initialSession(), phase: "done", headcount: 4 },
      { type: "RESET" },
    );
    expect(s.phase).toBe("setup");
    expect(s.headcount).toBe(0);
  });

  test("HYDRATE で状態を丸ごと復元", () => {
    const saved = { ...initialSession(), phase: "budget" as const, perPersonBudget: 800 };
    const s = sessionReducer(initialSession(), { type: "HYDRATE", state: saved });
    expect(s.phase).toBe("budget");
    expect(s.perPersonBudget).toBe(800);
  });
});
