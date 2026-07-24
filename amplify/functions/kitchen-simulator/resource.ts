import { defineFunction } from "@aws-amplify/backend";

// 遷移1回ごとの処理（DynamoDB 条件付き更新 + publish + 自己再投入）に余裕を持たせる
export const kitchenSimulator = defineFunction({ name: "kitchen-simulator", timeoutSeconds: 30 });
