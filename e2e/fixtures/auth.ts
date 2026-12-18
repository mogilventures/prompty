/* eslint-disable react-hooks/rules-of-hooks */
import { test as base, BrowserContext, Page } from "@playwright/test";

export type TestUser = {
  email: string;
  password: string;
  displayName: string;
  username: string;
  context: BrowserContext;
  page: Page;
};

export type GameTestFixtures = {
  hostUser: TestUser;
  playerUser: TestUser;
};

function generateTestCredentials(role: "host" | "player") {
  const timestamp = Date.now();
  const random = Math.random().toString(36).substring(7);
  return {
    email: `e2e-${role}-${timestamp}-${random}@test.local`,
    password: `TestPassword123!${timestamp}`,
    displayName: role === "host" ? "Test Host" : "Test Player",
    username: `test${role}_${timestamp}`.substring(0, 20),
  };
}

async function signInTestUser(
  page: Page,
  email: string,
  password: string,
  displayName: string
): Promise<void> {
  await page.goto("/dev/test-login");

  await page.waitForSelector('[data-testid="test-login-page"]', {
    timeout: 10000,
  });

  await page.getByTestId("signup-tab").click();

  await page.getByTestId("email-input").fill(email);
  await page.getByTestId("password-input").fill(password);
  await page.getByTestId("name-input").fill(displayName);

  await page.getByTestId("submit-button").click();

  const result = await Promise.race([
    page
      .waitForURL(/\/app\/dashboard/i, { timeout: 15000 })
      .then(() => "success" as const),
    page
      .getByTestId("error-message")
      .waitFor({ timeout: 10000 })
      .then(() => "error" as const),
  ]).catch(() => "timeout" as const);

  if (result === "error" || result === "timeout") {
    await page.getByTestId("signin-tab").click();

    await page.getByTestId("email-input").fill(email);
    await page.getByTestId("password-input").fill(password);

    await page.getByTestId("submit-button").click();

    await page.waitForURL(/\/app\/dashboard/i, { timeout: 15000 });
  }

  await page.waitForLoadState("networkidle");
}

async function handleOnboardingIfNeeded(
  page: Page,
  displayName: string,
  username: string
): Promise<void> {
  const welcomeWizardVisible = await page
    .getByText(/welcome to prompty/i)
    .isVisible({ timeout: 3000 })
    .catch(() => false);

  if (welcomeWizardVisible) {
    for (let step = 0; step < 10; step++) {
      const actionBtn = page.getByRole("button", {
        name: /let's get started|next|continue|skip|finish|done|save|get started/i,
      });

      if (await actionBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
        await actionBtn.click();
        await page.waitForTimeout(500);
      }

      const usernameInput = page.getByLabel(/username/i);
      if (await usernameInput.isVisible({ timeout: 500 }).catch(() => false)) {
        await usernameInput.fill(username);
        await page.waitForTimeout(300);
      }

      const nameInput = page.getByLabel(/display name|name/i);
      if (await nameInput.isVisible({ timeout: 500 }).catch(() => false)) {
        await nameInput.fill(displayName);
        await page.waitForTimeout(300);
      }

      const stillVisible = await page
        .getByText(/welcome to prompty|step \d|of \d/i)
        .isVisible({ timeout: 500 })
        .catch(() => false);

      if (!stillVisible) {
        break;
      }
    }

    await page.waitForLoadState("networkidle");
  }

  const usernameDialogVisible = await page
    .getByRole("heading", { name: /choose a username/i })
    .isVisible({ timeout: 2000 })
    .catch(() => false);

  if (usernameDialogVisible) {
    const usernameInput = page.getByLabel(/username/i);
    await usernameInput.fill(username);
    await page.waitForTimeout(500);

    const saveBtn = page.getByRole("button", { name: /save/i });
    await saveBtn.click();

    await page
      .getByRole("heading", { name: /choose a username/i })
      .waitFor({ state: "hidden", timeout: 10000 })
      .catch(() => {});

    await page.waitForLoadState("networkidle");
  }
}

export const test = base.extend<GameTestFixtures>({
  hostUser: async ({ browser }, use) => {
    const credentials = generateTestCredentials("host");

    const context = await browser.newContext();
    const page = await context.newPage();

    try {
      await signInTestUser(
        page,
        credentials.email,
        credentials.password,
        credentials.displayName
      );

      await handleOnboardingIfNeeded(
        page,
        credentials.displayName,
        credentials.username
      );

      await use({
        ...credentials,
        context,
        page,
      });
    } finally {
      await context.close();
    }
  },

  playerUser: async ({ browser }, use) => {
    const credentials = generateTestCredentials("player");

    const context = await browser.newContext();
    const page = await context.newPage();

    try {
      await signInTestUser(
        page,
        credentials.email,
        credentials.password,
        credentials.displayName
      );

      await handleOnboardingIfNeeded(
        page,
        credentials.displayName,
        credentials.username
      );

      await use({
        ...credentials,
        context,
        page,
      });
    } finally {
      await context.close();
    }
  },
});

export { expect } from "@playwright/test";
