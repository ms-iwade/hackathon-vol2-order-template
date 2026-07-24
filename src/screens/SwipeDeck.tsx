import { useEffect, useMemo, useState } from "react";
import type { CommittedItem, MenuItem, Member, NopeReason, Part } from "../domain/types";
import { PART_ORDER } from "../menu/parts";
import { planBudget, type Pools } from "../course/plan";
import { emptyNopeTally, pickNext, type NopeTally, type PickContext } from "../course/pick";
import { buildReason } from "../course/reasons";
import { useSwipe } from "../hooks/useSwipe";

interface Props {
  menu: MenuItem[];
  members: Member[];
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

const NOPE_LABELS: Array<{ key: NopeReason; label: string }> = [
  { key: "heavy", label: "重い" },
  { key: "expensive", label: "高い" },
  { key: "mood", label: "気分じゃない" },
];

// パートごとにアレルゲン除外したプールを作る。
function buildPools(menu: MenuItem[], members: Member[]): Pools {
  const allAllergens = [...new Set(members.flatMap((m) => m.allergens))];
  const pools: Pools = { MAIN: [], APPETIZER: [], SOUP_SALAD: [], DESSERT: [], BREAD: [] };
  for (const item of menu) {
    // シェアパートは全員のアレルゲンで除外。MAIN は担当者ごとに後で絞るのでここでは残す。
    if (item.part !== "MAIN" && item.allergens.some((a) => allAllergens.includes(a))) continue;
    pools[item.part].push(item);
  }
  return pools;
}

function minPartPrice(items: MenuItem[]): number {
  if (items.length === 0) return 0;
  return items.reduce((m, i) => Math.min(m, i.price), Infinity);
}

function applyNope(tally: NopeTally, reason: NopeReason, category: string): NopeTally {
  if (reason === "heavy") return { ...tally, heavy: tally.heavy + 1 };
  if (reason === "expensive") return { ...tally, expensive: tally.expensive + 1 };
  return {
    ...tally,
    moodCategories: {
      ...tally.moodCategories,
      [category]: (tally.moodCategories[category] ?? 0) + 1,
    },
  };
}

// 「小麦NGのたろうさんがいるので」の言及材料を1件返す（無ければ null）。
function findAllergenExclusion(members: Member[]): { member: string; allergen: string } | null {
  for (const m of members) {
    if (m.allergens.length > 0) return { member: m.name, allergen: m.allergens[0] };
  }
  return null;
}

export function SwipeDeck({
  menu,
  members,
  perPersonBudget,
  onCourseReady,
  onInsufficient,
}: Props) {
  const budget = perPersonBudget * members.length;
  const pools = useMemo(() => buildPools(menu, members), [menu, members]);
  const plan = useMemo(
    () => planBudget({ budget, memberCount: members.length, pools }),
    [budget, members.length, pools],
  );

  // 選ぶべき「枠」の並び: MAIN×人数 → シェア各枠。
  const slots = useMemo<Array<{ part: Part; assignee?: Member }>>(() => {
    if (!plan.ok) return [];
    const list: Array<{ part: Part; assignee?: Member }> = [];
    for (const m of members) list.push({ part: "MAIN", assignee: m });
    for (const part of PART_ORDER) {
      if (part === "MAIN") continue;
      for (let k = 0; k < plan.slots[part]; k++) list.push({ part });
    }
    return list;
  }, [plan, members]);

  const [committed, setCommitted] = useState<CommittedItem[]>([]);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [nopedIds, setNopedIds] = useState<Set<string>>(new Set());
  const [nope, setNope] = useState<NopeTally>(emptyNopeTally());
  const [slotIndex, setSlotIndex] = useState(0);
  const [pendingNope, setPendingNope] = useState<MenuItem | null>(null);

  const committedTotal = committed.reduce((s, c) => s + c.item.price, 0);

  // 現在の枠から次のカードを選ぶ。候補が無ければ null（枠スキップの合図）。
  const current = useMemo(() => {
    if (slotIndex >= slots.length) return null;
    const slot = slots[slotIndex];
    const allAllergens = [...new Set(members.flatMap((m) => m.allergens))];
    const avoidAllergens =
      slot.part === "MAIN" && slot.assignee ? slot.assignee.allergens : allAllergens;
    const excludeSpicy =
      slot.part === "MAIN" && slot.assignee
        ? slot.assignee.moods.includes("spicy")
        : members.some((m) => m.moods.includes("spicy"));
    const moodHeavy = members.some((m) => m.moods.includes("heavy"));
    const afterMinPrice = slots
      .slice(slotIndex + 1)
      .reduce((sum, s) => sum + minPartPrice(pools[s.part]), 0);
    const ctx: PickContext = {
      avoidAllergens,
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
    const item = pickNext(pools[slot.part], ctx);
    return item ? { item, slot } : null;
  }, [
    slotIndex,
    slots,
    pools,
    members,
    committed,
    nope,
    committedTotal,
    budget,
    likedIds,
    nopedIds,
  ]);

  function like() {
    if (!current) return;
    setCommitted((prev) => [
      ...prev,
      { item: current.item, part: current.slot.part, assigneeId: current.slot.assignee?.id },
    ]);
    setLikedIds((prev) => new Set(prev).add(current.item.id));
    setSlotIndex((i) => i + 1);
  }

  const { state: swipe, handlers } = useSwipe((dir) => {
    if (!current) return;
    if (dir === "like") like();
    else setPendingNope(current.item);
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

  function confirmNope(reason: NopeReason) {
    if (!pendingNope) return;
    setNopedIds((prev) => new Set(prev).add(pendingNope.id));
    setNope((prev) => applyNope(prev, reason, pendingNope.category));
    setPendingNope(null);
    // slotIndex は進めない（同じ枠で次のカードを出す）
  }

  const reasonText = buildReason(current.item, {
    assigneeName: current.slot.assignee?.name ?? null,
    excludedByAllergen: findAllergenExclusion(members),
    remaining: budget - committedTotal,
  });

  const rotate = swipe.dx / 20;

  return (
    <div className="screen swipe-deck" data-testid="swipe-deck">
      <div className="deck-header">
        <span className="part-label" data-testid="current-part">
          いま{PART_LABEL[current.slot.part]}を選んでいます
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
        <button
          type="button"
          data-testid="nope-button"
          className="nope"
          onClick={() => setPendingNope(current.item)}
        >
          NOPE
        </button>
        <button type="button" data-testid="like-button" className="like" onClick={like}>
          LIKE
        </button>
      </div>

      {pendingNope && (
        <div className="nope-reasons" data-testid="nope-reasons">
          <p>なんで？</p>
          {NOPE_LABELS.map((n) => (
            <button key={n.key} type="button" onClick={() => confirmNope(n.key)}>
              {n.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
