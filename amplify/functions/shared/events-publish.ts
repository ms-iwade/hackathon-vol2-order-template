// AppSync Events への SigV4 署名付き HTTP publish 共通ヘルパー。全コンシューマはここから import する
// （docs/specs/events-push-path.md）。
import { Sha256 } from "@aws-crypto/sha256-js";
import { HttpRequest } from "@smithy/protocol-http";
import { SignatureV4 } from "@smithy/signature-v4";

// AppSync Events の HTTP publish API はチャンネルパスの先頭スラッシュを要求する
// （Amplify JS の events.post() も内部で同様に正規化している）
function normalizeChannel(channel: string): string {
  return channel.startsWith("/") ? channel : `/${channel}`;
}

// AppSync Events へ IAM 認証で HTTP publish する（POST https://{httpDns}/event）
export async function publishEvent(channel: string, payload: unknown): Promise<void> {
  const hostname = process.env.EVENT_API_HTTP_ENDPOINT!;
  const region = process.env.AWS_REGION!;
  const signer = new SignatureV4({
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
      sessionToken: process.env.AWS_SESSION_TOKEN,
    },
    region,
    service: "appsync",
    sha256: Sha256,
  });
  const body = JSON.stringify({
    channel: normalizeChannel(channel),
    events: [JSON.stringify(payload)],
  });
  const request = new HttpRequest({
    method: "POST",
    protocol: "https:",
    hostname,
    path: "/event",
    headers: { "content-type": "application/json", host: hostname },
    body,
  });
  const signed = await signer.sign(request);
  const res = await fetch(`https://${hostname}/event`, {
    method: "POST",
    headers: signed.headers as Record<string, string>,
    body,
  });
  if (!res.ok) {
    throw new Error(`events publish failed: ${res.status} ${await res.text()}`);
  }
}
