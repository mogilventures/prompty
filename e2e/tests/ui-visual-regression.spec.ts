import { expect, test as base, type Page } from "@playwright/test";

const CONVEX_BACKEND = /\/\/[^/]+\.convex\.(cloud|site)\//;

const VIEWPORTS = [
  { name: "mobile", width: 375, height: 812 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1440, height: 900 },
] as const;

const THEMES = ["light", "dark"] as const;

const INK = "rgb(17, 18, 26)";
const PAPER = "rgb(249, 245, 237)";
const TRANSPARENT = "rgba(0, 0, 0, 0)";

const HERO_PAGES = [
  { path: "/", headerColor: INK },
  { path: "/events", headerColor: INK },
  { path: "/teams", headerColor: PAPER },
] as const;

const PUBLIC_PAGES = [
  { path: "/", minImages: 8 },
  { path: "/login", minImages: 0 },
  { path: "/join", minImages: 0 },
  { path: "/events", minImages: 3 },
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

          const details = page.getByRole("button", { name: "Add date & group size" });
          if (await details.count()) {
            await details.click();
            await expect(page.locator("textarea")).toBeVisible();
          }

          await expectRealImages(page, minImages);
          await expectNoHorizontalOverflow(page);
          if (viewport.name === "mobile") await expectNoInputZoom(page);
        });
      }

      for (const { path, headerColor } of HERO_PAGES) {
        test(`${path} header stays legible over the hero and after scrolling`, async ({ page }) => {
          await openPage(page, path);
          const header = page.getByRole("banner");
          const wordmark = header.getByRole("link", { name: "Prompty home" });
          const controls = header.locator("nav a:visible, nav button:visible");

          await expect(header).toHaveCSS("background-color", TRANSPARENT);
          await expect(wordmark).toHaveCSS("color", headerColor);
          for (const control of await controls.all()) {
            await expect(control).toHaveCSS("color", headerColor);
          }
          expect((await page.getByTestId("hero").boundingBox())?.y).toBe(0);

          const wordmarkBox = await wordmark.boundingBox();
          const headlineBox = await page.locator("h1").boundingBox();
          expect(wordmarkBox?.x).toBe(headlineBox?.x);

          await page.mouse.wheel(0, 600);
          await expect(header).not.toHaveCSS("background-color", TRANSPARENT);
          await expect(wordmark).not.toHaveCSS("color", headerColor);
          const foreground = await page
            .locator("body")
            .evaluate((body) => getComputedStyle(body).color);
          for (const control of await controls.all()) {
            await expect(control).toHaveCSS("color", foreground);
          }
        });
      }

      test("dealing a print swaps the ending and ground without moving the page", async ({
        page,
      }) => {
        await openPage(page, "/");
        const stack = page.getByTestId("photo-print-stack");
        const ending = page.getByTestId("hero-ending");
        const hero = page.getByTestId("hero");
        const heroHeight = (await hero.boundingBox())?.height;

        const expectPrint = async (text: string, ground: string) => {
          await expect(ending).toHaveText(text);
          await expect(hero).toHaveCSS("background-color", ground);
          expect((await hero.boundingBox())?.height).toBe(heroHeight);
        };

        await expectPrint("adopting 17 raccoons.", "rgb(63, 143, 210)");
        await stack.click();
        await expectPrint("giving up on step 4.", "rgb(200, 109, 40)");
        await stack.press("ArrowRight");
        await expectPrint('answering to "Gremlin."', "rgb(120, 133, 146)");
        await stack.press("Enter");
        await expectPrint("the dog passed.", "rgb(74, 149, 105)");
        await stack.press("ArrowLeft");
        await expectPrint('answering to "Gremlin."', "rgb(120, 133, 146)");

        const box = (await stack.boundingBox())!;
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x - 110, y, { steps: 8 });
        await page.mouse.up();
        await expectPrint("the dog passed.", "rgb(74, 149, 105)");
        await expectNoHorizontalOverflow(page);
      });

      test("sample round hides names, then reveals the result", async ({ page }) => {
        await openPage(page, "/");
        const cards = page.locator('[data-testid^="demo-card-"]');
        const verdict = page.getByTestId("demo-verdict");
        await expect(cards).toHaveCount(4);
        await expect(cards.getByText(/Dana|Kev|Jess R\.|Big Tom/)).toHaveCount(0);

        for (const [index, copy] of [
          "Correct.",
          "A tie. Now nobody's happy.",
          "The raccoons won. They usually do.",
          "A tie. Now nobody's happy.",
        ].entries()) {
          await cards.nth(index).click();
          await expect(cards.nth(index)).toHaveAttribute("aria-pressed", "true");
          await expect(verdict).toHaveText(copy);
        }

        await expect(cards.getByText(/^(Dana|Kev|Jess R\.|Big Tom)$/)).toHaveCount(4);
        await expect(cards.getByText(/^\d+%$/)).toHaveCount(4);
        await expect(page.getByTestId("demo-play-solo-cta")).toBeVisible();
        await expectNoHorizontalOverflow(page);
      });

      test("footer links work and the theme switcher applies", async ({ page }) => {
        for (const { path } of [...HERO_PAGES].reverse()) {
          await openPage(page, path);
          await expect(page.locator("main footer")).toHaveCount(0);
          await expect(page.locator('a[href="#"], a:not([href])')).toHaveCount(0);
        }

        const footer = page.getByRole("contentinfo");
        const opposite = theme === "light" ? "dark" : "light";
        await footer.getByText(opposite, { exact: true }).click();
        await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${opposite}\\b`));

        await expect(footer.getByRole("link", { name: "Contact" })).toHaveAttribute(
          "href",
          "mailto:hello@prompty.games"
        );
        await footer.getByRole("link", { name: "Privacy" }).click();
        await expect(page).toHaveURL(/\/terms#privacy$/);
        await expect(page.getByRole("heading", { name: "6. Privacy" })).toBeInViewport();
      });

      test("buyer blocks open their pages at the top", async ({ page }) => {
        for (const [name, path] of [
          [/2am taco detour/, "/events"],
          [/legal saw it/, "/teams"],
        ] as const) {
          await openPage(page, "/");
          await page.getByRole("link", { name }).click();
          await expect(page).toHaveURL(new RegExp(`${path}$`));
          await expect(page.locator("h1")).toBeInViewport();
          expect(await page.evaluate(() => window.scrollY)).toBe(0);
        }
      });

      test("room code bar takes a code to the join page", async ({ page }) => {
        await openPage(page, "/");
        const join = page.getByRole("button", { name: "Join room with code" });
        await expect(join).toBeDisabled();
        await page.getByLabel("Room code").fill("ab-12cd");
        await expect(join).toBeDisabled();
        await page.getByLabel("Room code").fill("ab12cd");
        await join.click();
        await expect(page).toHaveURL(/\/join\/AB12CD$/);
      });

      if (viewport.name === "mobile") {
        test("mobile menu reaches Parties, Work and Log in", async ({ page }) => {
          for (const [label, path] of [
            ["Parties", "/events"],
            ["Work", "/teams"],
            ["Log in", "/login"],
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
          const radio = plans.getByRole("radio", { name: new RegExp(`^${plan}`) });
          await radio.click();
          await expect(radio).toBeChecked();
          await expect(submit).toHaveText(label);
        }

        await plans.getByRole("radio", { name: /^Event Pass/ }).press("ArrowDown");
        await expect(plans.getByRole("radio", { name: /^Team Monthly/ })).toBeChecked();
        await expect(submit).toHaveText("Request Team Plan Setup");

        await page.getByRole("link", { name: "Continue with Team Monthly" }).click();
        await expect(page.getByRole("heading", { name: "Book the session." })).toBeInViewport();

        await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
        await page.getByRole("link", { name: "Book a team event — $149" }).click();
        await expect(submit).toHaveText("Request Event Pass Setup");
        await expect(page.getByRole("heading", { name: "Book the session." })).toBeInViewport();
      });

      test("/events hero occasions and prints stay in step", async ({ page }) => {
        await openPage(page, "/events");
        const ending = page.getByTestId("hero-ending");
        const hero = page.getByTestId("hero");
        const occasions = page.getByRole("group", { name: "Sample prints by occasion" });
        const heroHeight = (await hero.boundingBox())?.height;
        await expect(ending).toHaveText("the 2am taco detour.");

        await occasions.getByRole("button", { name: "30th birthday" }).click();
        await expect(ending).toHaveText("building her own gift.");
        await page.getByTestId("photo-print-stack").click();
        await expect(ending).toHaveText("the dog gave the toast.");
        await expect(occasions.getByRole("button", { name: "Wedding weekend" })).toHaveAttribute(
          "aria-pressed",
          "true"
        );
        expect((await hero.boundingBox())?.height).toBe(heroHeight);
        await expectNoHorizontalOverflow(page);
      });

      test("/events deck preview carries into the $49 request form", async ({ page }) => {
        await openPage(page, "/events");
        const cards = page.getByTestId("event-preview-card");
        await expect(cards).toHaveCount(3);

        await page
          .getByRole("group", { name: "Deck occasion" })
          .getByRole("button", { name: "Wedding" })
          .click();
        await page.getByLabel("Guest of honor").fill("Priya");
        await page.getByLabel("Inside joke 1").fill("the karaoke incident");
        await expect(cards.first()).toContainText("Priya");
        await expect(cards.first()).toContainText("the karaoke incident");

        await page.getByRole("button", { name: "Use these in my request" }).click();
        await expect(page.getByLabel("Occasion", { exact: true })).toHaveValue("Priya's wedding");
        await expect(page.getByLabel("Inside jokes or notes")).toHaveValue(/the karaoke incident/);
        await expect(page.getByTestId("submit-event-inquiry-btn")).toHaveText(
          "Request Event Kit Setup"
        );
        await expect(page.getByRole("heading", { name: "Book the party." })).toBeInViewport();
      });
    });
  }
}
