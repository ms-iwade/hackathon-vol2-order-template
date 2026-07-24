import type { CommittedItem, Member, MoodExclusion } from "../domain/types";

export type Phase = "setup" | "budget" | "swipe" | "running" | "done";

export interface SessionState {
  phase: Phase;
  members: Member[];
  perPersonBudget: number;
  course: CommittedItem[];
}

export type SessionAction =
  | { type: "ADD_MEMBER"; name: string; allergens: string[]; moods: MoodExclusion[] }
  | { type: "FINISH_SEATING" }
  | { type: "SET_BUDGET"; perPerson: number }
  | { type: "SET_COURSE"; course: CommittedItem[] }
  | { type: "FINISH" }
  | { type: "RESET" }
  | { type: "HYDRATE"; state: SessionState };

export function initialSession(): SessionState {
  return { phase: "setup", members: [], perPersonBudget: 0, course: [] };
}

export function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case "ADD_MEMBER":
      return {
        ...state,
        members: [
          ...state.members,
          {
            id: crypto.randomUUID(),
            name: action.name,
            allergens: action.allergens,
            moods: action.moods,
          },
        ],
      };
    case "FINISH_SEATING":
      if (state.members.length === 0) return state;
      return { ...state, phase: "budget" };
    case "SET_BUDGET":
      return { ...state, phase: "swipe", perPersonBudget: action.perPerson };
    case "SET_COURSE":
      return { ...state, phase: "running", course: action.course };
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
