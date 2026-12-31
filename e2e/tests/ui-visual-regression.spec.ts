import { expect, test as base, type Page } from "@playwright/test";

const CONVEX_BACKEND = /\/\/[^/]+\.convex\.(cloud|site)\//;

const VIEWPORTS = [
  { name: "mobile", width: 375, height: 812 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1440, height: 900 },
] as const;

const THEMES = ["light", "dark"] as const;

const PUBLIC_PAGES = [
  { path: "/", minImages: 1 },
  { path: "/login", minImages: 0 },
  { path: "/join", minImages: 0 },
  { path: "/events", minImages: 1 },
  { path: "/teams", minImages: 1 },
  { path: "/terms", minImages: 0 },
] as const;

const test = base.extend<{ offlineBackend: void }>({
  offlineBackend: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("console", (message) => {
        if (message.type() === "error") errors.push(message.text());
      });
      page.on("pageerror", (error) => errors.push(error.message));
      await page.route("**/_vercel/insights/**", (route) =>
        route.fulfill({ contentType: "application/javascript", body: "" })
      );
      await page.route(CONVEX_BACKEND, (route) => route.fulfill({ json: {} }));
      await page.routeWebSocket(CONVEX_BACKEND, () => {});
      await use();
      expect(errors, "console and page errors").toEqual([]);
    },
    { auto: true },
  ],
});

async function openPage(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator("h1").first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

async function expectNoHorizontalOverflow(page: Page) {
  await page.addStyleTag({ content: "html, body { overflow-x: visible !important; }" });
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      )
    )
    .toBeLessThanOrEqual(1);
  await expect
    .poll(
      () =>
        page.locator("h1, h2, button, input, textarea, a").evaluateAll((elements) => {
          const isInScroller = (element: Element) => {
            for (let node = element.parentElement; node; node = node.parentElement) {
              if (["auto", "scroll"].includes(getComputedStyle(node).overflowX)) return true;
            }
            return false;
          };
          return elements
            .filter((element) => {
              const { width, left, right } = element.getBoundingClientRect();
              const isCutOff = left < -1 || right > document.documentElement.clientWidth + 1;
              return width > 1 && element.checkVisibility() && isCutOff && !isInScroller(element);
            })
            .map((element) => element.outerHTML.slice(0, 160));
        }),
      { message: "headings and controls cut off at the viewport edge" }
    )
    .toEqual([]);
}

async function expectRealImages(page: Page, minImages: number) {
  await expect(page.locator('img[src*="placeholder.svg"]')).toHaveCount(0);
  const images = await page.locator("img:visible").all();
  for (const image of images) {
    await image.scrollIntoViewIfNeeded();
    await expect
      .poll(() =>
        image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)
      )
      .toBe(true);
  }
  expect(images.length).toBeGreaterThanOrEqual(minImages);
}

async function expectNoInputZoom(page: Page) {
  const tooSmall = await page.locator("input:visible, textarea:visible").evaluateAll((fields) =>
    (fields as HTMLInputElement[])
      .filter((field) => !["checkbox", "radio", "range", "button", "submit"].includes(field.type))
      .filter((field) => parseFloat(getComputedStyle(field).fontSize) < 16)
      .map((field) => field.outerHTML.slice(0, 160))
  );
  expect(tooSmall, "fields under 16px make iOS Safari zoom").toEqual([]);
}

for (const theme of THEMES) {
  for (const viewport of VIEWPORTS) {
    test.describe(`${viewport.name} ${viewport.width}x${viewport.height} ${theme}`, () => {
      test.use({
        viewport: { width: viewport.width, height: viewport.height },
        colorScheme: theme,
      });

      for (const { path, minImages } of PUBLIC_PAGES) {
        test(`${path} renders cleanly`, async ({ page }) => {
          await openPage(page, path);
          await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${theme}\\b`));

          const details = page.getByRole("button", { name: "Add event details" });
          if (await details.count()) {
            await details.click();
            await expect(page.locator("textarea")).toBeVisible();
          }

          await expectRealImages(page, minImages);
          await expectNoHorizontalOverflow(page);
          if (viewport.name === "mobile") await expectNoInputZoom(page);
        });
      }

      if (viewport.name !== "tablet") {
        test("sample round vote reveals results and next step", async ({ page }) => {
          await openPage(page, "/");
          const cards = page.locator('[data-testid^="demo-card-"]');
          await cards.first().click();

          await expect(cards.first()).toHaveAttribute("aria-pressed", "true");
          await expect(cards.getByText(/^\d+%$/)).toHaveCount(await cards.count());
          await expect(page.getByTestId("demo-play-solo-cta")).toBeVisible();
          await expectNoHorizontalOverflow(page);
        });
      }

      if (viewport.name === "mobile") {
        test("mobile menu reaches Event Kits and For Teams", async ({ page }) => {
          for (const [label, path] of [
            ["Event Kits", "/events"],
            ["For Teams", "/teams"],
          ]) {
            await openPage(page, "/");
            await page.getByTestId("mobile-menu-trigger").click();
            await page.getByRole("menuitem", { name: label }).click();
            await expect(page).toHaveURL(new RegExp(`${path}$`));
            await expect(page.locator("h1")).toBeVisible();
          }
        });
      }

      test("/teams submit label follows the selected plan", async ({ page }) => {
        await openPage(page, "/teams");
        const submit = page.getByTestId("submit-team-inquiry-btn");
        const plans = page.getByRole("radiogroup", { name: "Team event plan" });
        await expect(submit).toHaveText("Request Event Pass Setup");

        for (const [plan, label] of [
          ["Team Monthly", "Request Team Plan Setup"],
          ["Venue & Agency Partner", "Request Partner Demo"],
          ["Event Pass", "Request Event Pass Setup"],
        ]) {
          await plans.getByRole("radio", { name: new RegExp(`^${plan}`) }).click();
          await expect(submit).toHaveText(label);
        }

        await page.getByRole("button", { name: "Start Team Monthly — $99/mo" }).click();
        await expect(submit).toHaveText("Request Team Plan Setup");
      });

      test("/events deck preview carries into the $49 request form", async ({ page }) => {
        await openPage(page, "/events");
        const deckTitle = page.getByText(/^Sample Prompt Cards ·/);
        const initialTitle = await deckTitle.innerText();

        await page.getByRole("button", { name: "Wedding / Shower" }).click();
        await expect(deckTitle).not.toHaveText(initialTitle, { useInnerText: true });

        await page.getByRole("button", { name: "Use These Jokes" }).click();
        await expect(page.getByLabel("Occasion & Honoree")).toHaveValue("Maya's Wedding / Shower");
        await expect(page.getByTestId("submit-event-inquiry-btn")).toHaveText(
          "Request Event Kit Setup"
        );
        await expect(
          page.getByRole("heading", { name: "Get Your $49 Guest of Honor Kit" })
        ).toBeVisible();
      });
    });
  }
}
