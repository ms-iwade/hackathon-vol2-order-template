import type { CommittedItem, MoodExclusion } from "../domain/types";

export type Phase = "setup" | "budget" | "swipe" | "ready" | "running" | "done";

export interface SessionState {
  phase: Phase;
  headcount: number;
  // テーブル全員ぶんを合算したアレルゲン・気分（個人は区別しない）
  allergens: string[];
  moods: MoodExclusion[];
  perPersonBudget: number;
  course: CommittedItem[];
}

export type SessionAction =
  | { type: "SET_PARTY"; headcount: number; allergens: string[]; moods: MoodExclusion[] }
  | { type: "SET_BUDGET"; perPerson: number }
  | { type: "SET_COURSE"; course: CommittedItem[] }
  | { type: "CONFIRM_COURSE" }
  | { type: "RETRY_SWIPE" }
  | { type: "FINISH" }
  | { type: "RESET" }
  | { type: "HYDRATE"; state: SessionState };

export function initialSession(): SessionState {
  return { phase: "setup", headcount: 0, allergens: [], moods: [], perPersonBudget: 0, course: [] };
}

export function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case "SET_PARTY":
      if (action.headcount < 1) return state;
      return {
        ...state,
        phase: "budget",
        headcount: action.headcount,
        allergens: action.allergens,
        moods: action.moods,
      };
    case "SET_BUDGET":
      return { ...state, phase: "swipe", perPersonBudget: action.perPerson };
    case "SET_COURSE":
      return { ...state, phase: "ready", course: action.course };
    case "CONFIRM_COURSE":
      return { ...state, phase: "running" };
    case "RETRY_SWIPE":
      return { ...state, phase: "swipe", course: [] };
    case "FINISH":
      return { ...state, phase: "done" };
    case "RESET":
      return initialSession();
    case "HYDRATE":
      return action.state;
    default:
      return state;
  }
}
