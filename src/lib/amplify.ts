import { Amplify } from "aws-amplify";
import { generateClient } from "aws-amplify/data";
import type { Schema } from "../../amplify/data/resource";
import outputs from "../../amplify_outputs.json";

// configure → クライアント生成の順序をこのモジュール内で保証する。
// クライアントはここで1回だけ生成し、全体で import する
Amplify.configure(outputs);

// amplify_outputs.json の custom.events（backend.addOutput、docs/specs/events-push-path.md）は
// Amplify が自動では読み込まないため、Events クライアント設定として明示的にマージする。
const outputsWithEvents = outputs as typeof outputs & {
  custom?: { events?: { url: string; aws_region: string; default_authorization_type: string } };
};
const eventsConfig = outputsWithEvents.custom?.events;
if (eventsConfig) {
  const existing = Amplify.getConfig();
  Amplify.configure({
    ...existing,
    API: {
      ...existing.API,
      Events: {
        endpoint: eventsConfig.url,
        region: eventsConfig.aws_region,
        // デモ用にログイン不要。ゲスト（未認証 IAM）の一時認証情報で接続する
        defaultAuthMode: "iam",
      },
    },
  });
}

// デモ用にログイン不要。全リクエストをゲスト（未認証 IAM = identityPool）で発行する
export const client = generateClient<Schema>({ authMode: "identityPool" });
