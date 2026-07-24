import { useEffect, useRef, useState } from "react";
import { events, type EventsChannel } from "aws-amplify/data";
import { client } from "../lib/amplify";
import type { CommittedItem } from "../domain/types";
import type { OrderStatus } from "../../amplify/functions/shared/types";

export interface DishState {
  index: number;
  item: CommittedItem;
  orderId?: string;
  status: OrderStatus | "PENDING" | "ERROR";
}

const TABLE_ID = "table-1";

// items は placeOrder が受ける自由 JSON 配列。productId + quantity で送る。
function itemsPayload(c: CommittedItem): string {
  return JSON.stringify([{ productId: c.item.id, quantity: 1 }]);
}

// コースを1皿ずつ逐次発注する。前の皿が SERVED になったら次を発注する。
export function useCourseRunner(course: CommittedItem[]): {
  dishes: DishState[];
  allDone: boolean;
} {
  const [dishes, setDishes] = useState<DishState[]>(
    course.map((item, index) => ({ index, item, status: "PENDING" })),
  );
  const channelRef = useRef<EventsChannel | undefined>(undefined);
  const placedUpto = useRef(-1); // 発注済みの最大 index（重複発注を防ぐ）
  const orderIndex = useRef<Map<string, number>>(new Map()); // orderId → index

  async function placeDish(index: number) {
    if (index <= placedUpto.current || index >= course.length) return;
    placedUpto.current = index;
    const res = await client.mutations.placeOrder({
      tableId: TABLE_ID,
      items: itemsPayload(course[index]),
    });
    // GraphQL エラーは throw されず errors に入る
    if (res.errors && res.errors.length > 0) {
      setDishes((prev) => prev.map((d) => (d.index === index ? { ...d, status: "ERROR" } : d)));
      return;
    }
    const orderId = res.data?.id;
    if (orderId) {
      orderIndex.current.set(orderId, index);
      setDishes((prev) =>
        prev.map((d) => (d.index === index ? { ...d, orderId, status: "PLACED" } : d)),
      );
    }
  }

  // 発注済みの皿の最新ステータスを DB から取り込む（真実は DB）。
  async function refreshStatuses() {
    const { data, errors } = await client.models.Order.ordersByTable(
      { tableId: TABLE_ID },
      { sortDirection: "DESC", limit: 50 },
    );
    if (errors && errors.length > 0) return;
    setDishes((prev) =>
      prev.map((d) => {
        if (!d.orderId) return d;
        const order = data.find((o) => o.id === d.orderId);
        if (!order) return d;
        return { ...d, status: order.status as OrderStatus };
      }),
    );
  }

  useEffect(() => {
    let cancelled = false;

    async function start() {
      // 購読を先に張ってから1皿目を発注する（リプレイされないため順序が重要）
      try {
        const ch = await events.connect(`/table/${TABLE_ID}`);
        if (cancelled) {
          ch.close();
          return;
        }
        channelRef.current = ch;
        ch.subscribe({
          next: () => void refreshStatuses(),
          error: () => void 0,
        });
      } catch {
        // 購読できなくても発注は進める
      }
      await placeDish(0);
    }
    void start();

    return () => {
      cancelled = true;
      channelRef.current?.close();
    };
    // マウント時に1回だけ
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // SERVED になった皿の次を発注する。
  useEffect(() => {
    for (const d of dishes) {
      if (d.status === "SERVED") {
        void placeDish(d.index + 1);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dishes]);

  const allDone = dishes.length > 0 && dishes.every((d) => d.status === "SERVED");

  return { dishes, allDone };
}
