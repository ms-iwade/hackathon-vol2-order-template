import { useState } from "react";
import type { MoodExclusion } from "../domain/types";
import { Header } from "../components/Header";

// 選べるアレルゲン（seed の付与対象と揃える）。
const ALLERGEN_CHOICES = [
  "えび", "かに", "小麦", "そば", "卵", "乳", "落花生",
  "いか", "大豆", "鶏肉", "豚肉", "牛肉", "ごま",
];

const MOOD_CHOICES: Array<{ key: MoodExclusion; label: string }> = [
  { key: "spicy", label: "辛いの" },
  { key: "heavy", label: "重いの" },
];

const HEADCOUNTS = [1, 2, 3, 4, 5, 6, 7, 8];

interface Props {
  onConfirm: (headcount: number, allergens: string[], moods: MoodExclusion[]) => void;
}

export function PartySetup({ onConfirm }: Props) {
  const [headcount, setHeadcount] = useState(2);
  const [allergens, setAllergens] = useState<string[]>([]);
  const [moods, setMoods] = useState<MoodExclusion[]>([]);

  function toggle<T>(list: T[], value: T): T[] {
    return list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
  }

  return (
    <div className="screen party-setup" data-testid="party-setup">
      <Header />
      <h1>おまかせコース</h1>
      <p className="lead">人数と苦手なものだけ。あとは全部おまかせ。</p>

      <section className="field">
        <h2>何名ですか？</h2>
        <div className="tile-grid">
          {HEADCOUNTS.map((n) => (
            <button
              key={n}
              type="button"
              data-testid={`headcount-${n}`}
              className={`tile ${headcount === n ? "selected" : ""}`}
              onClick={() => setHeadcount(n)}
            >
              {n}
            </button>
          ))}
        </div>
      </section>

      <section className="field">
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
      </section>

      <section className="field">
        <h2>今日は気分じゃないもの</h2>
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
      </section>

      <button
        type="button"
        className="primary-cta"
        data-testid="party-confirm"
        onClick={() => onConfirm(headcount, allergens, moods)}
      >
        次へ
      </button>
    </div>
  );
}
