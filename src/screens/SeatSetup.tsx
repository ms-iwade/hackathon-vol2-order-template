import { useState } from "react";
import type { Member, MoodExclusion } from "../domain/types";

// フェーズ0で選べるアレルゲン（seed の付与対象と揃える）。
const ALLERGEN_CHOICES = [
  "えび", "かに", "小麦", "そば", "卵", "乳", "落花生",
  "いか", "大豆", "鶏肉", "豚肉", "牛肉", "ごま",
];

const MOOD_CHOICES: Array<{ key: MoodExclusion; label: string }> = [
  { key: "spicy", label: "辛いの" },
  { key: "heavy", label: "重いの" },
];

interface Props {
  members: Member[];
  onAddMember: (name: string, allergens: string[], moods: MoodExclusion[]) => void;
  onFinish: () => void;
}

// 端末を回す前提: "handoff"（次の人へ、の伏せ画面）と "input"（入力中）を交互に見せる。
type Screen = "handoff" | "input";

export function SeatSetup({ members, onAddMember, onFinish }: Props) {
  const [screen, setScreen] = useState<Screen>(members.length === 0 ? "input" : "handoff");
  const [name, setName] = useState("");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [moods, setMoods] = useState<MoodExclusion[]>([]);

  function toggle<T>(list: T[], value: T): T[] {
    return list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
  }

  function submitMember() {
    if (name.trim() === "") return;
    onAddMember(name.trim(), allergens, moods);
    setName("");
    setAllergens([]);
    setMoods([]);
    setScreen("handoff");
  }

  if (screen === "handoff") {
    return (
      <div className="screen seat-handoff" data-testid="seat-handoff">
        <p className="handoff-count">{members.length}人が入力済み</p>
        <h1>この端末を次の人へ渡してください</h1>
        <button type="button" data-testid="seat-next-person" onClick={() => setScreen("input")}>
          受け取った（入力する）
        </button>
        {members.length >= 1 && (
          <button
            type="button"
            data-testid="seat-finish"
            className="secondary"
            onClick={onFinish}
          >
            全員そろった（{members.length}名で始める）
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="screen seat-input" data-testid="seat-input">
      <h1>あなたのこと、教えてください</h1>
      <label>
        ニックネーム
        <input
          data-testid="seat-name-input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="なまえ"
        />
      </label>

      <h2>食べられないもの</h2>
      <p className="disclaimer">※参考値です。実際のアレルギー対応は店舗にご確認ください</p>
      <div className="tile-grid">
        {ALLERGEN_CHOICES.map((a) => (
          <button
            key={a}
            type="button"
            className={`tile ${allergens.includes(a) ? "selected" : ""}`}
            onClick={() => setAllergens((prev) => toggle(prev, a))}
          >
            {a}
          </button>
        ))}
      </div>

      <h2>今日は無しにするもの</h2>
      <div className="tile-grid">
        {MOOD_CHOICES.map((m) => (
          <button
            key={m.key}
            type="button"
            className={`tile ${moods.includes(m.key) ? "selected" : ""}`}
            onClick={() => setMoods((prev) => toggle(prev, m.key))}
          >
            {m.label}
          </button>
        ))}
      </div>

      <button
        type="button"
        data-testid="seat-submit"
        disabled={name.trim() === ""}
        onClick={submitMember}
      >
        入力おわり（次の人へ）
      </button>
    </div>
  );
}
