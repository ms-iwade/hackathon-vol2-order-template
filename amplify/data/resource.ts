import { type ClientSchema, a, defineData } from "@aws-amplify/backend";
import { placeOrder } from "../functions/place-order/resource";

const schema = a.schema({
  // 商品のマスタ（seed が投入）。
  // マスタデータのためフィルタなし list() での全件取得を許可する。
  // コア3項目 + 緩い options（属性拡張は参加者の余地）
  Product: a
    .model({
      name: a.string().required(),
      price: a.integer().required(),
      options: a.json(),
    })
    .authorization((allow) => [allow.authenticated()]),

  Order: a
    .model({
      tableId: a.string().required(),
      items: a.json().required(),
      status: a.string().required(),
      // 暗黙の createdAt は sortKey に指定できないため明示定義する
      placedAt: a.datetime(),
    })
    .secondaryIndexes((index) => [
      index("tableId").sortKeys(["placedAt"]).queryField("ordersByTable"),
    ])
    .authorization((allow) => [allow.authenticated()]),

  // 入口API: 検証 → DynamoDB保存のみ行い即レスポンス（イベント発行は outbox が担う）
  placeOrder: a
    .mutation()
    .arguments({
      tableId: a.string().required(),
      items: a.json().required(),
    })
    .returns(a.ref("Order"))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(placeOrder)),
});

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: {
    defaultAuthorizationMode: "userPool",
  },
});
