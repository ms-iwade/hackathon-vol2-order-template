import { describe, expect, test } from "vitest";
import { initialSession } from "./reducer";
import { clearSession, loadSession, saveSession } from "./storage";

// node 環境には localStorage が無いのでインメモリ実装を注入する。
function fakeStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

describe("storage", () => {
  test("保存した状態を読み戻せる", () => {
    const store = fakeStorage();
    const state = { ...initialSession(), phase: "budget" as const, perPersonBudget: 900 };
    saveSession(state, store);
    const loaded = loadSession(store);
    expect(loaded?.phase).toBe("budget");
    expect(loaded?.perPersonBudget).toBe(900);
  });

  test("何も無ければ null", () => {
    expect(loadSession(fakeStorage())).toBeNull();
  });

  test("壊れた JSON は null", () => {
    const store = fakeStorage();
    store.setItem("saize-omakase-session", "{ broken");
    expect(loadSession(store)).toBeNull();
  });

  test("clearSession で消える", () => {
    const store = fakeStorage();
    saveSession(initialSession(), store);
    clearSession(store);
    expect(loadSession(store)).toBeNull();
  });
});
