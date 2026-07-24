import type { SessionState } from "./reducer";

const KEY = "saize-omakase-session";

// テスト注入できるよう最小インターフェースで受ける。既定はブラウザの localStorage。
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function defaultStore(): Store | null {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

export function saveSession(state: SessionState, store: Store | null = defaultStore()): void {
  if (store === null) return;
  try {
    store.setItem(KEY, JSON.stringify(state));
  } catch {
    // 容量超過等は黙って諦める（永続化は必須ではない）
  }
}

export function loadSession(store: Store | null = defaultStore()): SessionState | null {
  if (store === null) return null;
  const raw = store.getItem(KEY);
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as SessionState;
  } catch {
    return null;
  }
}

export function clearSession(store: Store | null = defaultStore()): void {
  if (store === null) return;
  store.removeItem(KEY);
}
