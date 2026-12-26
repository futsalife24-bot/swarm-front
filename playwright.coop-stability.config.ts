import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  testMatch: "coop-connection-race.spec.ts",
  timeout: 120000,
  expect: { timeout: 30000 },
  workers: 1,
  use: {
    baseURL: "http://127.0.0.1:5196",
    launchOptions: { channel: "chrome" },
  },
  webServer: {
    command: "npm run dev -- --port 5196 --strictPort",
    url: "http://127.0.0.1:5196",
    reuseExistingServer: false,
    timeout: 600000,
  },
});
