import { defineConfig, devices } from "@playwright/test";

const BASE_URL = "http://127.0.0.1:4173";

export default defineConfig({
  testDir: "./e2e/tests",
  testMatch: "ui-visual-regression.spec.ts",
  outputDir: "test-results/ui-gate",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 2,
  reporter: "list",
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npm run build && npm run preview -- --host 127.0.0.1 --port 4173 --strictPort",
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 180000,
    env: {
      VITE_CONVEX_URL: "https://ui-gate.convex.cloud",
      VITE_STRIPE_EVENT_KIT_URL: "",
      VITE_STRIPE_TEAM_EVENT_URL: "",
      VITE_STRIPE_TEAM_MONTHLY_URL: "",
    },
  },
});
