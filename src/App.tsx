import { useEffect, useReducer, useState } from "react";
import type { MenuItem } from "./domain/types";
import { loadMenu } from "./menu/catalog";
import { initialSession, sessionReducer } from "./session/reducer";
import { Title } from "./screens/Title";
import { PartySetup } from "./screens/PartySetup";
import { BudgetSetup } from "./screens/BudgetSetup";
import { SwipeDeck } from "./screens/SwipeDeck";
import { CourseReady } from "./screens/CourseReady";
import { CourseProgress } from "./screens/CourseProgress";
import { Finished } from "./screens/Finished";
import "./App.css";

function OmakaseApp() {
  // リロードで毎回リセットする（永続化しない）
  const [state, dispatch] = useReducer(sessionReducer, undefined, initialSession);
  const [menu, setMenu] = useState<MenuItem[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [budgetError, setBudgetError] = useState("");
  const [started, setStarted] = useState(false);

  // メニューをマウント時に取得
  useEffect(() => {
    void (async () => {
      try {
        setMenu(await loadMenu());
      } catch (e) {
        setLoadError(e instanceof Error ? e.message : String(e));
      }
    })();
  }, []);

  if (!started) {
    return <Title onStart={() => setStarted(true)} />;
  }

  if (loadError !== "") {
    return (
      <div className="screen error-screen">
        <p className="error">メニューの取得に失敗しました: {loadError}</p>
        <button type="button" onClick={() => location.reload()}>
          再読み込み
        </button>
      </div>
    );
  }

  if (menu === null) {
    return <div className="screen">メニューを読み込んでいます…</div>;
  }

  switch (state.phase) {
    case "setup":
      return (
        <PartySetup
          onConfirm={(headcount, allergens, moods) =>
            dispatch({ type: "SET_PARTY", headcount, allergens, moods })
          }
        />
      );
    case "budget":
      return (
        <>
          {budgetError !== "" && <p className="error">{budgetError}</p>}
          <BudgetSetup
            memberCount={state.headcount}
            menu={menu}
            onConfirm={(perPerson) => dispatch({ type: "SET_BUDGET", perPerson })}
          />
        </>
      );
    case "swipe":
      return (
        <SwipeDeck
          menu={menu}
          headcount={state.headcount}
          allergens={state.allergens}
          moods={state.moods}
          perPersonBudget={state.perPersonBudget}
          onCourseReady={(course) => dispatch({ type: "SET_COURSE", course })}
          onInsufficient={(required) => {
            setBudgetError(`予算が足りません。合計${required}円以上が必要です`);
            dispatch({ type: "HYDRATE", state: { ...state, phase: "budget" } });
          }}
        />
      );
    case "ready":
      return (
        <CourseReady
          course={state.course}
          onStart={() => dispatch({ type: "CONFIRM_COURSE" })}
          onRetry={() => dispatch({ type: "RETRY_SWIPE" })}
        />
      );
    case "running":
      return (
        <CourseProgress course={state.course} onAllDone={() => dispatch({ type: "FINISH" })} />
      );
    case "done":
      return (
        <Finished course={state.course} onReset={() => dispatch({ type: "RESET" })} />
      );
  }
}

function App() {
  // 認証は廃止済み（ゲストアクセス）。Authenticator を挟まず直接描画する。
  return (
    <main className="omakase-root">
      <OmakaseApp />
    </main>
  );
}

export default App;
