import { randomUUID } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand } from "@aws-sdk/lib-dynamodb";
import type { Schema } from "../../data/resource";

const TABLE_NAME = process.env.ORDER_TABLE_NAME!;

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient());

// AWSJSON は文字列で届くことがあるため両対応でパースする（.claude/rules/amplify-client.md）
function parseJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

export const handler: Schema["placeOrder"]["functionHandler"] = async (event) => {
  // correlationId = orderId を入口で発番し、イベント detail で全コンシューマへ伝搬させる。
  // OrderPlaced の発行はハンドラでは行わない。Order テーブルの outbox
  // （DynamoDB Streams → EventBridge Pipes、amplify/backend.ts）が保存事実から発行する
  const orderId = randomUUID();
  const { tableId, items } = event.arguments;
  console.log(JSON.stringify({ stage: "received", correlationId: orderId, tableId }));

  // 要素の形は縛らない（緩い検証）
  const parsedItems = typeof items === "string" ? parseJson(items) : items;

  if (tableId.trim() === "" || !Array.isArray(parsedItems) || parsedItems.length === 0) {
    console.log(
      JSON.stringify({ stage: "error", correlationId: orderId, error: "validation_failed" }),
    );
    throw new Error("tableId must be non-empty and items must be a non-empty JSON array");
  }

  const now = new Date().toISOString();
  const order = {
    id: orderId,
    tableId,
    // DynamoDB 上は文字列（S）で保持する（amplify/backend.ts の outbox inputTemplate と整合させる）
    items: JSON.stringify(parsedItems),
    status: "PLACED",
    placedAt: now,
    createdAt: now,
    updatedAt: now,
  };

  try {
    // モデル自動生成クエリと整合させるため __typename / createdAt / updatedAt を自前でセットする
    await ddb.send(
      new PutCommand({ TableName: TABLE_NAME, Item: { ...order, __typename: "Order" } }),
    );
    console.log(JSON.stringify({ stage: "saved", correlationId: orderId, table: TABLE_NAME }));
  } catch (e) {
    console.log(JSON.stringify({ stage: "error", correlationId: orderId, error: String(e) }));
    throw e;
  }

  return order;
};
