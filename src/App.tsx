import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { events, type EventsChannel } from "aws-amplify/data";
import type { Schema } from "../amplify/data/resource";
import type { OrderStatus, OrderStatusChangedPayload } from "../amplify/functions/shared/types";
import { client } from "./lib/amplify";
import "./App.css";

type Product = Schema["Product"]["type"];
type Order = Schema["Order"]["type"];
type ConnectionState = "connecting" | "connected" | "disconnected";

interface FeedItem {
  id: string;
  receivedAt: string;
  body: string;
}

interface CartItem {
  productId: string;
  name: string;
  price: number;
  quantity: number;
}

interface OrderItem {
  productId: string;
  quantity: number;
}

// AppSync Events の subscribe next() に渡るデータ形状（event が実ペイロード）
interface ReceivedEvent {
  id: string;
  type: string;
  event: unknown;
}

interface ProductOptions {
  category?: string;
  menuNo?: string;
  imageUrl?: string;
  spicy?: boolean;
  alcohol?: boolean;
}

// options は AWSJSON = 文字列で届くため JSON.parse ガードが必要
function productOptions(p: Product): ProductOptions {
  if (typeof p.options !== "string") return {};
  try {
    const parsed: unknown = JSON.parse(p.options);
    return typeof parsed === "object" && parsed !== null ? (parsed as ProductOptions) : {};
  } catch {
    return {};
  }
}

const STATUS_LABEL: Record<OrderStatus, string> = {
  PLACED: "受付待ち",
  ACCEPTED: "受付済み",
  COOKING: "調理中",
  SERVED: "提供済み",
};

function isOrderStatusChangedPayload(value: unknown): value is OrderStatusChangedPayload {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { type?: unknown }).type === "OrderStatusChanged"
  );
}

// items は a.json() のため文字列で返ることがある両対応でパースする
function parseItems(raw: unknown): OrderItem[] {
  let value: unknown = raw;
  for (let i = 0; i < 2 && typeof value === "string"; i++) {
    try {
      value = JSON.parse(value);
    } catch {
      return [];
    }
  }
  return Array.isArray(value) ? (value as OrderItem[]) : [];
}

function describeError(e: unknown): string {
  if (e instanceof Error) {
    return e.message;
  }
  try {
    return JSON.stringify(e);
  } catch {
    return String(e);
  }
}

// data-testid 属性は E2E・動作確認用のセレクタ
function OrderHarness() {
  // デモ用にログイン不要。クライアント間 publish の from 表示に使う匿名の識別子
  const clientId = useRef(`guest-${Math.random().toString(36).slice(2, 8)}`).current;
  const [tableIdInput, setTableIdInput] = useState("table-1");
  const [tableId, setTableId] = useState("table-1");
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState("");
  const [connectionState, setConnectionState] = useState<ConnectionState>("connecting");
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [subscribeEpoch, setSubscribeEpoch] = useState(0);
  const [publishResult, setPublishResult] = useState("");
  const [testChannelPath, setTestChannelPath] = useState("");
  const [testResult, setTestResult] = useState("");
  const [invalidOrderResult, setInvalidOrderResult] = useState("");
  // 購読テストはボタン駆動の命令的操作のため ref 保持でよい（effect のゲートには使わない）
  const testChannelRef = useRef<EventsChannel | undefined>(undefined);

  // unmount 時にテスト購読を残さない（購読リーク防止）
  useEffect(() => () => testChannelRef.current?.close(), []);

  // Product マスタをマウント時に取得（マスタデータ全件取得のためフィルタなし list() 可）
  useEffect(() => {
    void (async () => {
      // limit 未指定だと既定 100 件で頭打ちになる（メニューは 97 件あり余裕がない）
      const { data, errors } = await client.models.Product.list({ limit: 500 });
      if (errors && errors.length > 0) {
        setError(errors.map((e) => e.message).join("; "));
        return;
      }
      setProducts([...data]);
    })();
  }, []);

  // そのテーブルの注文一覧の真実は DB（Order）。受信イベント・マウント・再接続のたびに再取得する
  const fetchOrders = useCallback(async () => {
    if (tableId === "") {
      return;
    }
    const { data, errors } = await client.models.Order.ordersByTable(
      { tableId },
      { sortDirection: "DESC", limit: 50 },
    );
    if (errors && errors.length > 0) {
      setError(errors.map((e) => e.message).join("; "));
      return;
    }
    setOrders([...data]);
  }, [tableId]);

  useEffect(() => {
    void fetchOrders();
  }, [fetchOrders]);

  // 選択中テーブルのチャンネルを購読し、後追い更新する。
  // Events は差分通知にすぎないため、受信時・接続確立時とも DB を再取得して真実に揃える。
  // subscribeEpoch を進める（再接続ボタン）と購読を張り直し、切断中の欠落を再取得で吸収する。
  // テーブル切替時は受信イベントフィードをクリア（別テーブルのログ混在を防ぐ。再接続では消さない）
  useEffect(() => {
    setFeed([]);
  }, [tableId]);

  useEffect(() => {
    if (tableId === "") {
      return;
    }
    let cancelled = false;
    let channel: EventsChannel | undefined;
    setConnectionState("connecting");

    void (async () => {
      try {
        const ch = await events.connect(`/table/${tableId}`);
        if (cancelled) {
          ch.close();
          return;
        }
        channel = ch;
        ch.subscribe({
          next: (data: ReceivedEvent) => {
            setFeed((prev) => [
              ...prev,
              {
                id: crypto.randomUUID(),
                receivedAt: new Date().toLocaleTimeString(),
                body: JSON.stringify(data.event),
              },
            ]);
            if (isOrderStatusChangedPayload(data.event)) {
              void fetchOrders();
            }
          },
          error: () => {
            setConnectionState("disconnected");
          },
        });
        setConnectionState("connected");
        void fetchOrders();
      } catch {
        if (!cancelled) {
          setConnectionState("disconnected");
        }
      }
    })();

    return () => {
      cancelled = true;
      channel?.close();
    };
  }, [tableId, subscribeEpoch, fetchOrders]);

  const handleSwitchTable = (e: FormEvent) => {
    e.preventDefault();
    setTableId(tableIdInput.trim());
  };

  const addToCart = (product: Product) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.productId === product.id);
      if (existing) {
        return prev.map((c) =>
          c.productId === product.id ? { ...c, quantity: c.quantity + 1 } : c,
        );
      }
      return [
        ...prev,
        { productId: product.id, name: product.name, price: product.price, quantity: 1 },
      ];
    });
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) =>
      prev
        .map((c) => (c.productId === productId ? { ...c, quantity: c.quantity - 1 } : c))
        .filter((c) => c.quantity > 0),
    );
  };

  const cartTotal = cart.reduce((sum, c) => sum + c.price * c.quantity, 0);

  // 送信より前に table/{tableId} 購読が張られている前提（カート操作の間に上の effect が完了する）。
  // 購読が遅れた分はリプレイされないため、この順序に暗黙依存しない設計（購読は tableId 確定時点で開始済み）
  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError("");
    setResult("");
    const items: OrderItem[] = cart.map((c) => ({ productId: c.productId, quantity: c.quantity }));
    const res = await client.mutations.placeOrder({ tableId, items: JSON.stringify(items) });
    if (res.errors && res.errors.length > 0) {
      setError(res.errors.map((err) => err.message).join("; "));
    } else {
      setResult(`注文を作成しました: ${res.data?.id ?? ""}`);
      setCart([]);
      await fetchOrders();
    }
    setSending(false);
  };

  // 切断中はイベントが届かない = 欠落の再現用
  const handleDisconnect = () => {
    void events.closeAll();
    setConnectionState("disconnected");
  };

  // 購読を張り直してから DB 再取得（effect 内）が走り、切断中の欠落を吸収する
  const handleReconnect = () => {
    setSubscribeEpoch((e) => e + 1);
  };

  // クライアント間 publish の検証（バックエンド非経由で購読者へ届く）
  const handleDirectPublish = async () => {
    setPublishResult("");
    try {
      await events.post(`/table/${tableId}`, {
        type: "ClientPing",
        from: clientId,
        sentAt: new Date().toISOString(),
      });
      setPublishResult("送信済み");
    } catch (e) {
      setPublishResult(`失敗: ${describeError(e)}`);
    }
  };

  // placeOrder の入力検証（異常系）を通常 UI を迂回して直接叩く検証用。
  // GraphQL エラーは throw されず戻り値の errors に入る（黙示失敗防止のため明示チェック）
  const handleInvalidOrderTest = async (
    label: string,
    input: { tableId: string; items: string },
  ) => {
    setInvalidOrderResult(`${label}: 送信中…`);
    const res = await client.mutations.placeOrder(input);
    if (res.errors && res.errors.length > 0) {
      setInvalidOrderResult(`${label}: エラー: ${res.errors.map((e) => e.message).join("; ")}`);
    } else {
      setInvalidOrderResult(`${label}: 成功（注文ID: ${res.data?.id ?? ""}）`);
      await fetchOrders();
    }
  };

  // 任意チャンネルの購読可否テスト
  const handleSubscribeTest = async () => {
    testChannelRef.current?.close();
    testChannelRef.current = undefined;
    setTestResult("接続中…");
    try {
      const ch = await events.connect(testChannelPath.trim());
      testChannelRef.current = ch;
      ch.subscribe({
        next: (data: ReceivedEvent) => {
          setTestResult(`購読OK・受信: ${JSON.stringify(data.event)}`);
        },
        error: (e: unknown) => {
          setTestResult(`購読拒否/エラー: ${describeError(e)}`);
        },
      });
      setTestResult("購読中（拒否されるとエラー表示に変わる。イベント受信で購読OKを確認できる）");
    } catch (e) {
      setTestResult(`接続エラー: ${describeError(e)}`);
    }
  };

  return (
    <main>
      <header>
        <form onSubmit={handleSwitchTable}>
          <input
            data-testid="table-id-input"
            value={tableIdInput}
            onChange={(e) => setTableIdInput(e.target.value)}
            placeholder="卓ID"
          />
          <button type="submit" data-testid="table-id-apply-button">
            卓を切替
          </button>
        </form>
        <div>
          <span className="login-id">{clientId}</span>
        </div>
      </header>
      <div className="connection-bar">
        <span data-testid="connection-status" className={`connection-status ${connectionState}`}>
          {connectionState}
        </span>
        <button type="button" data-testid="disconnect-button" onClick={handleDisconnect}>
          切断
        </button>
        <button type="button" data-testid="reconnect-button" onClick={handleReconnect}>
          再接続
        </button>
      </div>

      <h2>メニュー</h2>
      {products.length === 0 && (
        <p className="error">メニューがありません。`npm run seed` を実行してください</p>
      )}
      <ul className="product-list" data-testid="product-list">
        {products.map((p) => {
          const opts = productOptions(p);
          return (
            <li key={p.id} className="product-item">
              {opts.imageUrl !== undefined && (
                <img className="product-image" src={opts.imageUrl} alt="" loading="lazy" />
              )}
              <span className="product-name">
                {p.name}（{p.price}円）
              </span>
              <button type="button" data-testid="add-to-cart-button" onClick={() => addToCart(p)}>
                追加
              </button>
            </li>
          );
        })}
      </ul>

      <h2>カート</h2>
      <ul className="cart-list" data-testid="cart-list">
        {cart.map((c) => (
          <li key={c.productId} className="cart-item">
            <span>
              {c.name} x{c.quantity}
            </span>
            <button type="button" onClick={() => removeFromCart(c.productId)}>
              −
            </button>
          </li>
        ))}
      </ul>
      <p className="cart-total" data-testid="cart-total">
        合計: {cartTotal}円
      </p>
      <form onSubmit={handleSubmit}>
        <button
          type="submit"
          data-testid="place-order-button"
          disabled={sending || cart.length === 0 || tableId === ""}
        >
          注文を送信
        </button>
      </form>
      {error !== "" && <p className="error">{error}</p>}
      {result !== "" && <p data-testid="place-order-result">{result}</p>}

      <h2>注文状況（{tableId}）</h2>
      <ul className="order-list" data-testid="order-list">
        {orders.map((o) => (
          <li key={o.id} className="order-item">
            <span className={`status-badge status-${o.status}`}>
              {STATUS_LABEL[o.status as OrderStatus] ?? o.status}
            </span>
            <span className="order-items">
              {parseItems(o.items)
                .map((it) => `${it.productId} x${it.quantity}`)
                .join(", ")}
            </span>
            <time>{o.placedAt ? new Date(o.placedAt).toLocaleTimeString() : ""}</time>
          </li>
        ))}
      </ul>

      <h2>受信イベント</h2>
      <ul className="event-feed" data-testid="event-feed">
        {feed.map((f) => (
          <li key={f.id}>
            <time>{f.receivedAt}</time>
            <span className="event-body">{f.body}</span>
          </li>
        ))}
      </ul>

      <h2>検証ツール</h2>
      <div className="debug-tools">
        <div className="debug-row">
          <button
            type="button"
            data-testid="direct-publish-button"
            onClick={handleDirectPublish}
            disabled={tableId === ""}
          >
            直接publish（/table/{tableId}）
          </button>
          <span data-testid="direct-publish-result">{publishResult}</span>
        </div>
        <div className="debug-row">
          <input
            data-testid="subscribe-test-input"
            value={testChannelPath}
            onChange={(e) => setTestChannelPath(e.target.value)}
            placeholder="/table/{tableId} などのチャンネルパス"
          />
          <button
            type="button"
            data-testid="subscribe-test-button"
            onClick={handleSubscribeTest}
            disabled={testChannelPath.trim() === ""}
          >
            購読テスト
          </button>
        </div>
        <div className="debug-result" data-testid="subscribe-test-result">
          {testResult}
        </div>
        <div className="debug-row">
          <button
            type="button"
            data-testid="invalid-order-empty-items-button"
            onClick={() => handleInvalidOrderTest("空items", { tableId, items: "[]" })}
            disabled={tableId === ""}
          >
            空itemsで注文
          </button>
          <button
            type="button"
            data-testid="invalid-order-non-array-items-button"
            onClick={() => handleInvalidOrderTest("非配列items", { tableId, items: "{}" })}
            disabled={tableId === ""}
          >
            非配列itemsで注文
          </button>
          <button
            type="button"
            data-testid="invalid-order-empty-table-button"
            onClick={() =>
              handleInvalidOrderTest("空tableId", {
                tableId: " ",
                items: JSON.stringify([{ productId: "product-ramen", quantity: 1 }]),
              })
            }
          >
            空tableIdで注文
          </button>
          <button
            type="button"
            data-testid="invalid-order-unknown-product-button"
            onClick={() =>
              handleInvalidOrderTest("存在しない商品ID", {
                tableId,
                items: JSON.stringify([{ productId: "no-such-product", quantity: 1 }]),
              })
            }
            disabled={tableId === ""}
          >
            存在しない商品IDで注文
          </button>
        </div>
        <div className="debug-result" data-testid="invalid-order-result">
          {invalidOrderResult}
        </div>
      </div>
    </main>
  );
}

// デモ用にログイン不要。Authenticator を挟まず、そのまま注文ハーネスを表示する
function App() {
  return <OrderHarness />;
}

export default App;
