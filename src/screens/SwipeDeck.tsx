import { useEffect, useMemo, useState } from "react";
import type { CommittedItem, MenuItem, MoodExclusion, Part } from "../domain/types";
import { PART_ORDER } from "../menu/parts";
import { planBudget, type Pools } from "../course/plan";
import { emptyNopeTally, pickNext, type NopeTally, type PickContext } from "../course/pick";
import { buildReason } from "../course/reasons";
import { useSwipe } from "../hooks/useSwipe";

interface Props {
  menu: MenuItem[];
  headcount: number;
  allergens: string[];
  moods: MoodExclusion[];
  perPersonBudget: number;
  onCourseReady: (course: CommittedItem[]) => void;
  onInsufficient: (required: number) => void;
}

const PART_LABEL: Record<Part, string> = {
  MAIN: "メイン",
  APPETIZER: "前菜",
  SOUP_SALAD: "サラダ・スープ",
  DESSERT: "デザート",
  BREAD: "焼きたてパン",
};

// パートごとにアレルゲン除外したプールを作る（全パート共通のアレルゲンで絞る）。
function buildPools(menu: MenuItem[], allergens: string[]): Pools {
  const pools: Pools = { MAIN: [], APPETIZER: [], SOUP_SALAD: [], DESSERT: [], BREAD: [] };
  for (const item of menu) {
    if (item.allergens.some((a) => allergens.includes(a))) continue;
    pools[item.part].push(item);
  }
  return pools;
}

function minPartPrice(items: MenuItem[]): number {
  if (items.length === 0) return 0;
  return items.reduce((m, i) => Math.min(m, i.price), Infinity);
}

// Nope された品のカテゴリを控えめにする（理由は聞かず、同系統の点を下げるだけ）。
function penalizeCategory(tally: NopeTally, category: string): NopeTally {
  return {
    ...tally,
    moodCategories: {
      ...tally.moodCategories,
      [category]: (tally.moodCategories[category] ?? 0) + 1,
    },
  };
}

export function SwipeDeck({
  menu,
  headcount,
  allergens,
  moods,
  perPersonBudget,
  onCourseReady,
  onInsufficient,
}: Props) {
  const budget = perPersonBudget * headcount;
  const excludeSpicy = moods.includes("spicy");
  const moodHeavy = moods.includes("heavy");

  const pools = useMemo(() => buildPools(menu, allergens), [menu, allergens]);
  const plan = useMemo(
    () => planBudget({ budget, memberCount: headcount, pools }),
    [budget, headcount, pools],
  );

  // 選ぶべき「枠」の並び: MAIN×人数 → シェア各枠。
  const slots = useMemo<Part[]>(() => {
    if (!plan.ok) return [];
    const list: Part[] = [];
    for (let k = 0; k < headcount; k++) list.push("MAIN");
    for (const part of PART_ORDER) {
      if (part === "MAIN") continue;
      for (let k = 0; k < plan.slots[part]; k++) list.push(part);
    }
    return list;
  }, [plan, headcount]);

  const [committed, setCommitted] = useState<CommittedItem[]>([]);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [nopedIds, setNopedIds] = useState<Set<string>>(new Set());
  const [nope, setNope] = useState<NopeTally>(emptyNopeTally());
  const [slotIndex, setSlotIndex] = useState(0);

  const committedTotal = committed.reduce((s, c) => s + c.item.price, 0);

  // 現在の枠から次のカードを選ぶ。候補が無ければ null（枠スキップの合図）。
  const current = useMemo(() => {
    if (slotIndex >= slots.length) return null;
    const part = slots[slotIndex];
    const afterMinPrice = slots
      .slice(slotIndex + 1)
      .reduce((sum, p) => sum + minPartPrice(pools[p]), 0);
    const ctx: PickContext = {
      avoidAllergens: allergens,
      excludeSpicy,
      likedCategories: committed.map((c) => c.item.category),
      moodHeavy,
      nope,
      committedTotal,
      afterMinPrice,
      budget,
      likedIds,
      nopedIds,
    };
    const item = pickNext(pools[part], ctx);
    return item ? { item, part } : null;
  }, [
    slotIndex,
    slots,
    pools,
    allergens,
    excludeSpicy,
    moodHeavy,
    committed,
    nope,
    committedTotal,
    budget,
    likedIds,
    nopedIds,
  ]);

  function like() {
    if (!current) return;
    setCommitted((prev) => [...prev, { item: current.item, part: current.part }]);
    setLikedIds((prev) => new Set(prev).add(current.item.id));
    setSlotIndex((i) => i + 1);
  }

  function nopeCard() {
    if (!current) return;
    setNopedIds((prev) => new Set(prev).add(current.item.id));
    setNope((prev) => penalizeCategory(prev, current.item.category));
    // slotIndex は進めない（同じ枠で次のカードを出す）
  }

  const { state: swipe, handlers } = useSwipe((dir) => {
    if (!current) return;
    if (dir === "like") like();
    else nopeCard();
  });

  // 予算不足の通知
  useEffect(() => {
    if (!plan.ok) onInsufficient(plan.required);
  }, [plan, onInsufficient]);

  // コース確定の通知（全枠を消化 & 1品以上）
  useEffect(() => {
    if (plan.ok && slotIndex >= slots.length && committed.length > 0) {
      onCourseReady(committed);
    }
  }, [plan.ok, slotIndex, slots.length, committed, onCourseReady]);

  // 候補が尽きた枠を飛ばす
  useEffect(() => {
    if (plan.ok && slotIndex < slots.length && current === null) {
      setSlotIndex((i) => i + 1);
    }
  }, [plan.ok, slotIndex, slots.length, current]);

  if (!plan.ok) return null;

  if (!current) {
    return (
      <div className="screen" data-testid="swipe-empty">
        候補を探しています…
      </div>
    );
  }

  // 大量除外が効いたアレルゲンを1つ拾う（理由文の材料）。
  const excludedAllergen = allergens.length > 0 ? allergens[0] : null;
  const reasonText = buildReason(current.item, {
    excludedByAllergen: excludedAllergen,
    remaining: budget - committedTotal,
  });

  const rotate = swipe.dx / 20;

  return (
    <div className="screen swipe-deck" data-testid="swipe-deck">
      <div className="deck-header">
        <span className="part-label" data-testid="current-part">
          いま{PART_LABEL[current.part]}を選んでいます
        </span>
        <span className="remaining" data-testid="remaining-budget">
          残り {budget - committedTotal}円
        </span>
      </div>

      <div
        className="card"
        data-testid="swipe-card"
        style={{ transform: `translateX(${swipe.dx}px) rotate(${rotate}deg)` }}
        {...handlers}
      >
        {current.item.imageUrl ? (
          <img
            className="card-image"
            src={current.item.imageUrl}
            alt={current.item.name}
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
        ) : (
          <div className="card-image placeholder">{current.item.name}</div>
        )}
        <div className="card-body">
          <h2>{current.item.name}</h2>
          <p className="price">{current.item.price}円</p>
          <p className="reason" data-testid="card-reason">
            {reasonText}
          </p>
        </div>
        {swipe.dx > 40 && <div className="stamp like">LIKE</div>}
        {swipe.dx < -40 && <div className="stamp nope">NOPE</div>}
      </div>

      <div className="deck-buttons">
        <button type="button" data-testid="nope-button" className="nope" onClick={nopeCard}>
          ✕
        </button>
        <button type="button" data-testid="like-button" className="like" onClick={like}>
          ♥
        </button>
      </div>
    </div>
  );
}
