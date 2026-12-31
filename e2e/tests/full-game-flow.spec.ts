import { test, expect } from "../fixtures/auth";
import { Page } from "@playwright/test";
import {
  mockImageGeneration,
  getRoomState,
  waitForPhase,
  waitForVoteCount,
} from "../helpers/convex";

async function setupAndStartGame(
  hostPage: Page,
  playerPage: Page
): Promise<string> {
  await hostPage.getByTestId("create-room-button").click();
  await hostPage.waitForURL(/\/room\//, { timeout: 10000 });

  const roomCodeBadge = hostPage.getByTestId("room-code");
  await expect(roomCodeBadge).toBeVisible({ timeout: 5000 });
  const roomCode = await roomCodeBadge.textContent();

  if (!roomCode || !/^[A-Z0-9]{6}$/.test(roomCode)) {
    throw new Error(`Invalid room code: ${roomCode}`);
  }

  await playerPage.getByTestId("join-room-button").click();
  const roomCodeInput = playerPage.getByPlaceholder(/enter 6-character code/i);
  await expect(roomCodeInput).toBeVisible({ timeout: 5000 });
  await roomCodeInput.fill(roomCode);
  await playerPage.getByRole("button", { name: /^join$/i }).click();
  await playerPage.waitForURL(/\/room\//, { timeout: 10000 });

  await expect(hostPage.getByTestId("player-count")).toContainText("2/8", {
    timeout: 10000,
  });

  const startButton = hostPage.getByRole("button", { name: /start game/i });
  await expect(startButton).toBeEnabled();
  await startButton.click();

  await Promise.all([
    hostPage.waitForURL(/\/play\//, { timeout: 15000 }),
    playerPage.waitForURL(/\/play\//, { timeout: 15000 }),
  ]);

  return roomCode;
}

async function submitPrompts(
  hostPage: Page,
  playerPage: Page,
  hostPrompt = "A happy robot playing guitar",
  playerPrompt = "A sleepy cat on a cloud"
): Promise<void> {
  await expect(hostPage.getByTestId("prompt-input")).toBeVisible({
    timeout: 10000,
  });
  await expect(playerPage.getByTestId("prompt-input")).toBeVisible({
    timeout: 10000,
  });

  await hostPage.getByTestId("prompt-input").fill(hostPrompt);
  await hostPage.getByTestId("submit-prompt-button").click();
  await expect(hostPage.getByTestId("prompt-submitted-indicator")).toBeVisible({
    timeout: 5000,
  });

  await playerPage.getByTestId("prompt-input").fill(playerPrompt);
  await playerPage.getByTestId("submit-prompt-button").click();

  await Promise.race([
    expect(playerPage.getByTestId("prompt-submitted-indicator")).toBeVisible({ timeout: 5000 }),
    expect(playerPage.getByRole("heading", { name: /generating ai masterpieces/i })).toBeVisible({ timeout: 5000 }),
  ]);
}

async function skipReveal(page: Page): Promise<void> {
  const grid = page.getByTestId("voting-grid");
  const skipButton = page.getByTestId("skip-reveal-button");
  await expect(grid.or(skipButton)).toBeVisible({ timeout: 15000 });
  if (await skipButton.isVisible()) await skipButton.click();
  await expect(grid).toBeVisible();
}

async function completeVoting(
  hostPage: Page,
  playerPage: Page
): Promise<void> {
  await Promise.all([skipReveal(hostPage), skipReveal(playerPage)]);

  const hostVotableImage = hostPage
    .locator('[data-testid^="image-card-"]')
    .filter({
      hasNot: hostPage.locator('[data-testid="own-image-indicator"]'),
    })
    .first();
  await hostVotableImage.click();
  await expect(hostPage.getByTestId("vote-submitted-indicator")).toBeVisible({
    timeout: 5000,
  });

  const playerVotableImage = playerPage
    .locator('[data-testid^="image-card-"]')
    .filter({
      hasNot: playerPage.locator('[data-testid="own-image-indicator"]'),
    })
    .first();
  await playerVotableImage.click();
  await Promise.race([
    expect(playerPage.getByTestId("vote-submitted-indicator")).toBeVisible({ timeout: 5000 }),
    expect(playerPage.getByTestId("results-phase")).toBeVisible({ timeout: 5000 }),
  ]);
}

test.describe("Full Game Flow", () => {
  test("two players can create and join a room", async ({
    hostUser,
    playerUser,
  }) => {
    const { page: hostPage } = hostUser;
    const { page: playerPage } = playerUser;

    await expect(hostPage).toHaveURL(/\/app\/dashboard/);
    await expect(playerPage).toHaveURL(/\/app\/dashboard/);

    await hostPage.getByTestId("create-room-button").click();

    await hostPage.waitForURL(/\/room\//, { timeout: 10000 });

    const roomCodeBadge = hostPage.getByTestId("room-code");
    await expect(roomCodeBadge).toBeVisible({ timeout: 5000 });
    const roomCode = await roomCodeBadge.textContent();
    expect(roomCode).toMatch(/^[A-Z0-9]{6}$/);

    console.log(`Room code: ${roomCode}`);

    await expect(hostPage.getByTestId("player-count")).toBeVisible();

    await playerPage.getByTestId("join-room-button").click();

    const roomCodeInput = playerPage.getByPlaceholder(/enter 6-character code/i);
    await expect(roomCodeInput).toBeVisible({ timeout: 5000 });

    await roomCodeInput.fill(roomCode!);

    await playerPage.getByRole("button", { name: /^join$/i }).click();

    await playerPage.waitForURL(/\/room\//, { timeout: 10000 });

    await expect(hostPage.getByTestId("player-count")).toContainText("2/8", { timeout: 10000 });
    await expect(playerPage.getByTestId("player-count")).toContainText("2/8", { timeout: 10000 });

    const startButton = hostPage.getByRole("button", { name: /start game/i });
    await expect(startButton).toBeEnabled({ timeout: 5000 });
  });

  test("host can start game with 2 players", async ({
    hostUser,
    playerUser,
  }) => {
    const { page: hostPage } = hostUser;
    const { page: playerPage } = playerUser;

    await hostPage.getByTestId("create-room-button").click();
    await hostPage.waitForURL(/\/room\//, { timeout: 10000 });

    const roomCodeBadge = hostPage.getByTestId("room-code");
    await expect(roomCodeBadge).toBeVisible({ timeout: 5000 });
    const roomCode = await roomCodeBadge.textContent();

    await playerPage.getByTestId("join-room-button").click();
    const roomCodeInput = playerPage.getByPlaceholder(/enter 6-character code/i);
    await roomCodeInput.fill(roomCode!);
    await playerPage.getByRole("button", { name: /^join$/i }).click();
    await playerPage.waitForURL(/\/room\//, { timeout: 10000 });

    await expect(hostPage.getByTestId("player-count")).toContainText("2/8", { timeout: 10000 });

    const startButton = hostPage.getByRole("button", { name: /start game/i });
    await expect(startButton).toBeEnabled();
    await startButton.click();

    await Promise.all([
      hostPage.waitForURL(/\/play\//, { timeout: 15000 }),
      playerPage.waitForURL(/\/play\//, { timeout: 15000 }),
    ]);

    await expect(hostPage.locator("body")).toContainText(/round/i);
    await expect(playerPage.locator("body")).toContainText(/round/i);
  });

  test("players can complete prompt phase", async ({ hostUser, playerUser }) => {
    const { page: hostPage } = hostUser;
    const { page: playerPage } = playerUser;

    const roomCode = await setupAndStartGame(hostPage, playerPage);

    await submitPrompts(hostPage, playerPage);

    await expect(hostPage.getByRole("heading", { name: /generating ai masterpieces/i })).toBeVisible({
      timeout: 15000,
    });
    await expect(playerPage.getByRole("heading", { name: /generating ai masterpieces/i })).toBeVisible({
      timeout: 15000,
    });

    const result = await mockImageGeneration(roomCode);
    expect(result.success).toBe(true);
    expect(result.imageCount).toBe(2);
  });

  test("players can complete voting phase", async ({ hostUser, playerUser }) => {
    const { page: hostPage } = hostUser;
    const { page: playerPage } = playerUser;

    const roomCode = await setupAndStartGame(hostPage, playerPage);
    await submitPrompts(hostPage, playerPage);

    await expect(hostPage.getByRole("heading", { name: /generating ai masterpieces/i })).toBeVisible({
      timeout: 15000,
    });
    const mockResult = await mockImageGeneration(roomCode);
    expect(mockResult.success).toBe(true);

    await waitForPhase(roomCode, "voting");
    await expect(hostPage.getByTestId("voting-phase")).toBeVisible({
      timeout: 15000,
    });
    await expect(playerPage.getByTestId("voting-phase")).toBeVisible({
      timeout: 15000,
    });

    await skipReveal(hostPage);
    await expect(hostPage.getByTestId("image-card-0")).toBeVisible();
    await expect(hostPage.getByTestId("image-card-1")).toBeVisible();

    await completeVoting(hostPage, playerPage);

    const state = await getRoomState(roomCode);
    expect(state.voteCount).toBe(2);
  });

  test("results phase shows winner and scores correctly", async ({
    hostUser,
    playerUser,
  }) => {
    const { page: hostPage } = hostUser;
    const { page: playerPage } = playerUser;

    const roomCode = await setupAndStartGame(hostPage, playerPage);
    await submitPrompts(hostPage, playerPage);
    await expect(hostPage.getByRole("heading", { name: /generating ai masterpieces/i })).toBeVisible({
      timeout: 15000,
    });
    await mockImageGeneration(roomCode);
    await waitForPhase(roomCode, "voting");
    await expect(hostPage.getByTestId("voting-phase")).toBeVisible({
      timeout: 15000,
    });
    await completeVoting(hostPage, playerPage);

    await waitForPhase(roomCode, "results");

    await expect(hostPage.getByTestId("results-phase")).toBeVisible({
      timeout: 15000,
    });
    await expect(hostPage.getByTestId("winner-image").first()).toBeVisible();
    await expect(hostPage.getByTestId("winner-prompt").first()).toBeVisible();
    await expect(hostPage.getByTestId("scoreboard")).toBeVisible();

    const roomState = await getRoomState(roomCode);
    expect(roomState.players.every((p) => p.score >= 10)).toBe(true);
  });

  test("complete game flow: prompt -> generating -> voting -> results", async ({
    hostUser,
    playerUser,
  }) => {
    const { page: hostPage } = hostUser;
    const { page: playerPage } = playerUser;

    await hostPage.getByTestId("create-room-button").click();
    await hostPage.waitForURL(/\/room\//, { timeout: 10000 });

    const roomCodeBadge = hostPage.getByTestId("room-code");
    const roomCode = (await roomCodeBadge.textContent())!;

    await playerPage.getByTestId("join-room-button").click();
    await playerPage.getByPlaceholder(/enter 6-character code/i).fill(roomCode);
    await playerPage.getByRole("button", { name: /^join$/i }).click();
    await playerPage.waitForURL(/\/room\//, { timeout: 10000 });

    await expect(hostPage.getByTestId("player-count")).toContainText("2/8", {
      timeout: 10000,
    });

    await hostPage.getByRole("button", { name: /start game/i }).click();
    await Promise.all([
      hostPage.waitForURL(/\/play\//, { timeout: 15000 }),
      playerPage.waitForURL(/\/play\//, { timeout: 15000 }),
    ]);

    await expect(hostPage.getByTestId("prompt-input")).toBeVisible({
      timeout: 10000,
    });

    await hostPage.getByTestId("prompt-input").fill("A robot playing chess");
    await hostPage.getByTestId("submit-prompt-button").click();
    await expect(
      hostPage.getByTestId("prompt-submitted-indicator")
    ).toBeVisible({ timeout: 5000 });

    await playerPage.getByTestId("prompt-input").fill("A cat flying a spaceship");
    await playerPage.getByTestId("submit-prompt-button").click();
    await Promise.race([
      expect(playerPage.getByTestId("prompt-submitted-indicator")).toBeVisible({ timeout: 5000 }),
      expect(playerPage.getByRole("heading", { name: /generating ai masterpieces/i })).toBeVisible({ timeout: 5000 }),
    ]);

    await expect(hostPage.getByRole("heading", { name: /generating ai masterpieces/i })).toBeVisible({
      timeout: 15000,
    });

    const mockResult = await mockImageGeneration(roomCode);
    expect(mockResult.success).toBe(true);
    expect(mockResult.imageCount).toBe(2);

    await waitForPhase(roomCode, "voting");
    await expect(hostPage.getByTestId("voting-phase")).toBeVisible({
      timeout: 15000,
    });

    await Promise.all([skipReveal(hostPage), skipReveal(playerPage)]);

    const hostVotable = hostPage
      .locator('[data-testid^="image-card-"]')
      .filter({
        hasNot: hostPage.locator('[data-testid="own-image-indicator"]'),
      })
      .first();
    await hostVotable.click();

    const playerVotable = playerPage
      .locator('[data-testid^="image-card-"]')
      .filter({
        hasNot: playerPage.locator('[data-testid="own-image-indicator"]'),
      })
      .first();
    await playerVotable.click();

    await waitForVoteCount(roomCode, 2);
    const stateAfterVoting = await getRoomState(roomCode);
    expect(stateAfterVoting.voteCount).toBe(2);

    await waitForPhase(roomCode, "results");
    await expect(hostPage.getByTestId("results-phase")).toBeVisible({
      timeout: 15000,
    });
    await expect(playerPage.getByTestId("results-phase")).toBeVisible({
      timeout: 15000,
    });

    await expect(hostPage.getByTestId("winner-image").first()).toBeVisible();
    await expect(hostPage.getByTestId("scoreboard")).toBeVisible();

    const finalState = await getRoomState(roomCode);
    console.log("Final game state:", JSON.stringify(finalState, null, 2));

    expect(finalState.players.every((p) => p.score > 0)).toBe(true);
    expect(finalState.voteCount).toBe(2);
  });
});

test.describe("Authentication Flow", () => {
  test("user can sign up and reach dashboard", async ({ hostUser }) => {
    const { page } = hostUser;

    await expect(page).toHaveURL(/\/app\/dashboard/);

    await expect(page.getByText(/welcome back/i)).toBeVisible();
  });

  test("user can sign out", async ({ hostUser }) => {
    const { page } = hostUser;

    await page.getByRole("button", { name: /sign out/i }).click();

    await expect(page.getByRole("heading", { level: 1, name: /DMV license photo taken right after/i })).toBeVisible({ timeout: 10000 });
  });
});

test.describe("Room Management", () => {
  test("player sees waiting message when not host", async ({
    hostUser,
    playerUser,
  }) => {
    const { page: hostPage } = hostUser;
    const { page: playerPage } = playerUser;

    await hostPage.getByTestId("create-room-button").click();
    await hostPage.waitForURL(/\/room\//, { timeout: 10000 });

    const roomCodeBadge = hostPage.getByTestId("room-code");
    const roomCode = await roomCodeBadge.textContent();

    await playerPage.getByTestId("join-room-button").click();
    await playerPage.getByPlaceholder(/enter 6-character code/i).fill(roomCode!);
    await playerPage.getByRole("button", { name: /^join$/i }).click();
    await playerPage.waitForURL(/\/room\//, { timeout: 10000 });

    await expect(
      playerPage.getByText(/waiting for host/i).first()
    ).toBeVisible({ timeout: 5000 });

    const playerStartButton = playerPage.getByRole("button", {
      name: /start game/i,
    });
    await expect(playerStartButton).not.toBeVisible();
  });

  test("can copy room code", async ({ hostUser }) => {
    const { page } = hostUser;

    await page.getByTestId("create-room-button").click();
    await page.waitForURL(/\/room\//, { timeout: 10000 });

    const roomCodeBadge = page.getByTestId("room-code");
    await expect(roomCodeBadge).toBeVisible();

    const copyButton = page.getByLabel(/copy code/i);
    await copyButton.click();

    await expect(copyButton).toBeVisible();
  });
});
