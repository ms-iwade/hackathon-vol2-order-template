import { useState } from "react";
import type { MenuItem } from "../domain/types";
import { Header } from "../components/Header";

interface Props {
  memberCount: number;
  menu: MenuItem[];
  onConfirm: (perPerson: number) => void;
}

// メインの最安値。予算下限の判定に使う。
function minMainPrice(menu: MenuItem[]): number {
  return menu.filter((i) => i.part === "MAIN").reduce((m, i) => Math.min(m, i.price), Infinity);
}

const PRESETS = [800, 1000, 1500, 2000];

export function BudgetSetup({ memberCount, menu, onConfirm }: Props) {
  const [perPerson, setPerPerson] = useState<number>(1000);
  const minMain = minMainPrice(menu);
  const total = perPerson * memberCount;
  const enough = total >= minMain * memberCount;

  return (
    <div className="screen budget" data-testid="budget-screen">
      <Header />
      <h1>1人あたり、いくらまで？</h1>
      <p className="member-count">{memberCount}名</p>

      <div className="tile-grid">
        {PRESETS.map((p) => (
          <button
            key={p}
            type="button"
            className={`tile ${perPerson === p ? "selected" : ""}`}
            onClick={() => setPerPerson(p)}
          >
            {p}円
          </button>
        ))}
      </div>

      <label>
        <input
          type="number"
          data-testid="budget-input"
          value={perPerson}
          min={0}
          step={100}
          onChange={(e) => setPerPerson(Number(e.target.value))}
        />
      </label>

      <p className="budget-total" data-testid="budget-total">
        合計 {total}円まで
      </p>

      {!enough && (
        <p className="error" data-testid="budget-insufficient">
          予算が足りません。1人あたり{minMain}円以上にしてください
        </p>
      )}

      <button
        type="button"
        data-testid="budget-confirm"
        disabled={!enough}
        onClick={() => onConfirm(perPerson)}
      >
        この予算でコースを組む
      </button>
    </div>
  );
}
