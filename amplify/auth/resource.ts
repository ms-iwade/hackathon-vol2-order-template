import { defineAuth } from "@aws-amplify/backend";

/**
 * 認証リソース。
 *
 * デモ用にログイン機能は使わない。ただし Cognito Identity Pool の
 * ゲスト（未認証 IAM ロール）を発行するために defineAuth 自体は残す必要がある。
 * data/resource.ts の `allow.guest()` により Identity Pool の未認証アクセスが有効化され、
 * フロントはサインインせず匿名の一時 IAM 認証情報で API を叩く。
 *
 * ここで宣言する email ログインは User Pool を成立させるための最小構成で、
 * フロントには Authenticator を出さないため実際には使われない。
 * @see https://docs.amplify.aws/react/build-a-backend/auth
 */
export const auth = defineAuth({
  loginWith: {
    email: true,
  },
});
