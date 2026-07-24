import { defineFunction } from "@aws-amplify/backend";

// resourceGroupName: 'data' — カスタムミューテーションのハンドラが
// data のテーブルへアクセスするため、data スタックに同居させて循環依存を防ぐ
export const placeOrder = defineFunction({
  name: "place-order",
  resourceGroupName: "data",
});
