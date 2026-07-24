// EventBridge カスタムバスを流れるドメインイベントの共通定義。
// 全コンシューマはここから import する。
// OrderPlaced の発行元は Order テーブルの outbox（DynamoDB Streams → EventBridge Pipes、
// amplify/backend.ts）。入口 Lambda は発行しない。

export const ORDER_EVENT_SOURCE = "order.api";
export const ORDER_PLACED_DETAIL_TYPE = "OrderPlaced";

// 入口保存時は PLACED。ACCEPTED（受付）→ COOKING（調理中）→ SERVED（提供）への遷移は
// キッチンシミュレータ（issue #3）が担う
export type OrderStatus = "PLACED" | "ACCEPTED" | "COOKING" | "SERVED";

export const ORDER_STATUS = {
  PLACED: "PLACED",
  ACCEPTED: "ACCEPTED",
  COOKING: "COOKING",
  SERVED: "SERVED",
} as const satisfies Record<string, OrderStatus>;

export interface OrderPlacedDetail {
  orderId: string;
  tableId: string;
  // a.json() フィールドのため AWSJSON = 文字列として届く
  items: string;
  status: OrderStatus;
  placedAt: string;
}

// キッチンシミュレータ（issue #3）が table/{tableId} へ push するステータス変更差分通知
export interface OrderStatusChangedPayload {
  type: "OrderStatusChanged";
  orderId: string;
  tableId: string;
  status: OrderStatus;
}
