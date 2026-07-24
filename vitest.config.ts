import { defineConfig } from 'vitest/config'

// テスト専用設定。vite.config.ts とは分離する（vite 8 と vitest 同梱 vite の
// 型衝突を避けるため）。純関数テストのみで JSX を含まないため react プラグインは不要。
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
