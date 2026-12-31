// @vitest-environment node
import { convexTest, type TestConvex } from "convex-test";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import schema from "../schema";
import {
  computeImageCacheKey,
  DEFAULT_PROVIDER_ORDER,
  executeWithProviderFallback,
  getProviderModelsStatus,
  ImageSafetyBlockError,
  IMAGE_GENERATION_FAILED_MESSAGE,
  NO_PROVIDERS_AVAILABLE_MESSAGE,
  normalizeImageModel,
  parseProviderOrder,
  resolveAvailableProviderChain,
  SAFETY_BLOCK_MESSAGE,
  type CanonicalImageModel,
  type ProviderGenerationOutput,
} from "../generate/providers";
import {
  FAL_FLUX_SCHNELL_COST_USD,
  FAL_FLUX_SCHNELL_ENDPOINT,
  FAL_FLUX_SCHNELL_INFERENCE_STEPS,
  generateWithFal,
  parseFalFluxResponse,
} from "../generate/fal";
import { generateWithGoogle } from "../generate/google";
import { createEnhancedPrompt } from "../generate/lib";
import { generateWithOpenAI } from "../generate/openai";
import { COMEDY_LENSES, type ComedyLens } from "../lib/comedyLens";

function makeOutput(model: CanonicalImageModel): ProviderGenerationOutput {
  const provider = model.startsWith("google/")
    ? "google"
    : model.startsWith("fal/")
      ? "fal"
      : "openai";
  const cost =
    provider === "fal" ? 0.003 : provider === "google" ? 0.039 : 0.007;
  return {
    imageBytes: new Uint8Array([1, 2, 3]),
    model,
    provider,
    estimatedCostUsd: cost,
    metadata: {
      model,
      provider,
      timestamp: 1_700_000_000_000,
      estimatedCost: cost,
      costCurrency: "USD",
    },
  };
}

describe("image provider registry and fallback chain", () => {
  it("normalizes canonical IDs and maps legacy google/gemini-3-pro-image-preview alias", () => {
    expect(normalizeImageModel("google/gemini-2.5-flash-image")).toBe(
      "google/gemini-2.5-flash-image",
    );
    expect(normalizeImageModel("google/gemini-3-pro-image-preview")).toBe(
      "google/gemini-2.5-flash-image",
    );
    expect(normalizeImageModel("fal/flux-schnell")).toBe("fal/flux-schnell");
    for (const openAIModel of [
      "openai/gpt-image-2.5-flare",
      "openai/dall-e-3",
      "openai/gpt-4o-vision-edit",
    ]) {
      expect(normalizeImageModel(openAIModel)).toBe("openai/gpt-image-2.5-flare");
    }
    expect(normalizeImageModel("unknown/model")).toBeNull();
    expect(normalizeImageModel("")).toBeNull();
  });

  it("parses IMAGE_PROVIDER_ORDER with defaults, deduplication, and legacy aliases", () => {
    expect(parseProviderOrder(undefined)).toEqual([...DEFAULT_PROVIDER_ORDER]);
    expect(parseProviderOrder("   ")).toEqual([...DEFAULT_PROVIDER_ORDER]);
    expect(
      parseProviderOrder(
        "fal/flux-schnell, google/gemini-3-pro-image-preview, fal/flux-schnell, bogus/model",
      ),
    ).toEqual(["fal/flux-schnell", "google/gemini-2.5-flash-image"]);
    expect(parseProviderOrder("not-a-model")).toEqual([
      ...DEFAULT_PROVIDER_ORDER,
    ]);
  });

  it("skips providers whose API key env var is unset", () => {
    expect(
      resolveAvailableProviderChain({
        env: {
          FAL_KEY: "fal-key-only",
        },
      }),
    ).toEqual(["fal/flux-schnell"]);

    expect(
      resolveAvailableProviderChain({
        env: {
          GOOGLE_GENAI_API_KEY: "google-alt-key",
          OPENAI_API_KEY: "openai-key",
        },
      }),
    ).toEqual(["openai/gpt-image-2.5-flare", "google/gemini-2.5-flash-image"]);

    expect(
      resolveAvailableProviderChain({ env: { GOOGLE_AI_API_KEY: " key " } }),
    ).toEqual(["google/gemini-2.5-flash-image"]);

    expect(
      resolveAvailableProviderChain({
        preferredModel: "openai/dall-e-3",
        env: {
          GEMINI_API_KEY: "gemini-key",
          FAL_KEY: "fal-key",
          OPENAI_API_KEY: "openai-key",
        },
      }),
    ).toEqual([
      "openai/gpt-image-2.5-flare",
      "fal/flux-schnell",
      "google/gemini-2.5-flash-image",
    ]);
  });

  it("defaults to Flux, then Flare, then Gemini", () => {
    expect(DEFAULT_PROVIDER_ORDER).toEqual([
      "fal/flux-schnell",
      "openai/gpt-image-2.5-flare",
      "google/gemini-2.5-flash-image",
    ]);
  });

  it("drops models priced above MAX_IMAGE_COST_USD", () => {
    const keys = { FAL_KEY: "f", GEMINI_API_KEY: "g" };
    const chainFor = (MAX_IMAGE_COST_USD?: string) =>
      resolveAvailableProviderChain({ env: { ...keys, MAX_IMAGE_COST_USD } });

    expect(chainFor("0.01")).toEqual(["fal/flux-schnell"]);
    expect(chainFor("0")).toEqual([]);
    expect(chainFor()).toHaveLength(2);
    expect(chainFor("not-a-price")).toHaveLength(2);
    expect(chainFor("-1")).toHaveLength(2);
  });

  it("does not retry a safety-blocked prompt on another provider", async () => {
    const called: CanonicalImageModel[] = [];
    const result = await executeWithProviderFallback(
      ["fal/flux-schnell", "google/gemini-2.5-flash-image"],
      async (model) => {
        called.push(model);
        throw new ImageSafetyBlockError("blocked");
      },
    );

    expect(called).toEqual(["fal/flux-schnell"]);
    expect(result).toMatchObject({ ok: false, error: SAFETY_BLOCK_MESSAGE });
  });

  it("reports catalog status with IMAGE_PROVIDER_ORDER driving defaultModel", () => {
    const status = getProviderModelsStatus({
      IMAGE_PROVIDER_ORDER: "fal/flux-schnell,google/gemini-2.5-flash-image",
      FAL_KEY: "test-fal",
    });

    expect(status.defaultModel).toBe("fal/flux-schnell");
    expect(
      status.models.find((m) => m.id === "fal/flux-schnell")?.available,
    ).toBe(true);
    expect(
      status.models.find((m) => m.id === "google/gemini-2.5-flash-image")
        ?.available,
    ).toBe(false);
  });

  it("falls back from Gemini to Fal.ai when Gemini fails", async () => {
    const called: CanonicalImageModel[] = [];

    const result = await executeWithProviderFallback(
      ["google/gemini-2.5-flash-image", "fal/flux-schnell", "openai/gpt-image-2.5-flare"],
      async (model) => {
        called.push(model);
        if (model === "google/gemini-2.5-flash-image") {
          throw new Error("Gemini quota or upstream error");
        }
        return makeOutput(model);
      },
    );

    expect(called).toEqual([
      "google/gemini-2.5-flash-image",
      "fal/flux-schnell",
    ]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.model).toBe("fal/flux-schnell");
      expect(result.provider).toBe("fal");
      expect(result.estimatedCostUsd).toBe(0.003);
      expect(result.attempts).toEqual([
        {
          model: "google/gemini-2.5-flash-image",
          error: "Gemini quota or upstream error",
        },
      ]);
    }
  });

  it("returns an explicit failure with no silent placeholder when all providers fail", async () => {
    const result = await executeWithProviderFallback(
      ["google/gemini-2.5-flash-image", "fal/flux-schnell"],
      async (model) => {
        throw new Error(`${model} unavailable`);
      },
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("google/gemini-2.5-flash-image");
      expect(result.error).toContain("fal/flux-schnell");
      expect(result.attempts).toHaveLength(2);
    }
  });

  it("returns an explicit failure when no providers have API keys configured", async () => {
    const chain = resolveAvailableProviderChain({ env: {} });
    const result = await executeWithProviderFallback(chain, async (model) =>
      makeOutput(model),
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("No image generation providers");
      expect(result.attempts).toEqual([]);
    }
  });
});

describe("computeImageCacheKey", () => {
  it("produces deterministic SHA-256 hex hashes with whitespace/case/alias normalization", async () => {
    const h1 = await computeImageCacheKey(
      "  Draw a   hero ",
      "Laser   Cat",
      "google/gemini-2.5-flash-image",
    );
    const h2 = await computeImageCacheKey(
      "draw a hero",
      "laser cat",
      "google/gemini-3-pro-image-preview",
    );
    const h3 = await computeImageCacheKey(
      "draw a hero",
      "laser cat",
      "fal/flux-schnell",
    );

    expect(h1).toMatch(/^[a-f0-9]{64}$/);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });

  it("prevents field boundary collisions between questionText and prompt", async () => {
    const a = await computeImageCacheKey("a b", "c", "fal/flux-schnell");
    const b = await computeImageCacheKey("a", "b c", "fal/flux-schnell");
    expect(a).not.toBe(b);
  });

  it("separates every lens and work-safe mode, treating a missing lens as auto", async () => {
    const keyFor = (options?: Parameters<typeof computeImageCacheKey>[3]) =>
      computeImageCacheKey("Draw", "a cat", "fal/flux-schnell", options);
    const keys = await Promise.all([
      ...COMEDY_LENSES.map(({ id }) => keyFor({ lens: id })),
      keyFor({ workSafeStrict: true }),
    ]);
    expect(new Set(keys).size).toBe(COMEDY_LENSES.length + 1);
    expect(await keyFor()).toBe(keys[0]);
  });
});

describe("Fal.ai Flux Schnell adapter via injected fetch seam", () => {
  it("sends the expected Flux Schnell request, and downloads the image", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];

    const fetchFn: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      calls.push({ url, init });

      if (url === FAL_FLUX_SCHNELL_ENDPOINT) {
        return new Response(
          JSON.stringify({
            images: [
              {
                url: "https://fal.media/files/generated-1024.jpeg",
                width: 1024,
                height: 1024,
                content_type: "image/jpeg",
              },
            ],
            seed: 987654,
            has_nsfw_concepts: [false],
          }),
          {
            status: 200,
            headers: { "Content-Type": "application/json" },
          },
        );
      }

      if (url === "https://fal.media/files/generated-1024.jpeg") {
        return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), {
          status: 200,
          headers: { "Content-Type": "image/jpeg" },
        });
      }

      return new Response("Not Found", { status: 404 });
    };

    const output = await generateWithFal(
      "a golden retriever DJing at a disco",
      "Show what happens when",
      {
        apiKey: "fal-secret-key",
        fetchFn,
        now: () => 1_750_000_000_000,
      },
    );

    expect(calls).toHaveLength(2);
    expect(calls[0].url).toBe(FAL_FLUX_SCHNELL_ENDPOINT);
    expect(calls[0].init?.method).toBe("POST");
    expect(calls[0].init?.headers).toEqual({
      Authorization: "Key fal-secret-key",
      "Content-Type": "application/json",
    });

    const parsedBody = JSON.parse(String(calls[0].init?.body));
    expect(parsedBody).toMatchObject({
      image_size: "square_hd",
      num_inference_steps: FAL_FLUX_SCHNELL_INFERENCE_STEPS,
      num_images: 1,
      enable_safety_checker: true,
    });
    expect(parsedBody.prompt).toContain("Show what happens when");
    expect(parsedBody.prompt).toContain("golden retriever DJing");

    expect(output).toEqual({
      imageBytes: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
      model: "fal/flux-schnell",
      provider: "fal",
      estimatedCostUsd: FAL_FLUX_SCHNELL_COST_USD,
      metadata: {
        model: "fal/flux-schnell",
        provider: "fal",
        seed: 987654,
        inference_steps: 4,
        estimatedCost: 0.003,
        costCurrency: "USD",
        timestamp: 1_750_000_000_000,
      },
    });
  });

  it("propagates HTTP errors cleanly without leaking FAL_KEY", async () => {
    const secretKey = "fal-super-secret-value";
    const fetchFn: typeof fetch = async () =>
      new Response("Rate limit exceeded", { status: 429 });

    await expect(
      generateWithFal(
        "a cat",
        "Draw",
        {
          apiKey: secretKey,
          fetchFn,
        },
      ),
    ).rejects.toThrow(/Fal\.ai API error \(429\)/);

    try {
      await generateWithFal(
        "a cat",
        "Draw",
        {
          apiKey: secretKey,
          fetchFn,
        },
      );
    } catch (error) {
      expect(String(error)).not.toContain(secretKey);
    }
  });

  it("validates malformed, empty, invalid-URL, and NSFW Fal.ai responses", () => {
    expect(() => parseFalFluxResponse(null)).toThrow(/JSON object/);
    expect(() => parseFalFluxResponse({ images: [] })).toThrow(/any images/);
    expect(() =>
      parseFalFluxResponse({ images: [{ url: "javascript:alert(1)" }] }),
    ).toThrow(/invalid image URL/);
    expect(() =>
      parseFalFluxResponse({
        images: [{ url: "https://fal.media/x.jpg" }],
        has_nsfw_concepts: [true],
      }),
    ).toThrow(/safety checker/);
    expect(
      parseFalFluxResponse({
        images: [
          {
            url: "https://fal.media/ok.jpg",
            content_type: "image/jpeg",
          },
        ],
        seed: 42,
      }),
    ).toEqual({
      imageUrl: "https://fal.media/ok.jpg",
      seed: 42,
      contentType: "image/jpeg",
    });
  });
});

describe("Gemini adapter safety classification", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  async function runGeminiFirst(finishReason: string, content?: unknown) {
    vi.stubEnv("GEMINI_API_KEY", "test-gemini-key");
    const fetchMock = vi.fn(async () =>
      Response.json({ candidates: [{ finishReason, content }] }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const thrown: unknown[] = [];
    const called: CanonicalImageModel[] = [];
    const result = await executeWithProviderFallback(
      ["google/gemini-2.5-flash-image", "fal/flux-schnell"],
      async (model) => {
        called.push(model);
        if (model !== "google/gemini-2.5-flash-image") {
          return makeOutput(model);
        }
        try {
          return await generateWithGoogle("a cat", "Draw");
        } catch (error) {
          thrown.push(error);
          throw error;
        }
      },
    );
    expect(fetchMock).toHaveBeenCalledOnce();
    return { result, called, thrown };
  }

  it.each(["IMAGE_PROHIBITED_CONTENT", "PROHIBITED_CONTENT", "IMAGE_SAFETY"])(
    "stops the chain when Gemini finishes with %s",
    async (finishReason) => {
      const { result, called, thrown } = await runGeminiFirst(finishReason);
      expect(thrown[0]).toBeInstanceOf(ImageSafetyBlockError);
      expect(called).toEqual(["google/gemini-2.5-flash-image"]);
      expect(result).toMatchObject({ ok: false, error: SAFETY_BLOCK_MESSAGE });
    },
  );

  it("ignores image bytes attached to a safety finish", async () => {
    const { result } = await runGeminiFirst("IMAGE_SAFETY", {
      parts: [{ inlineData: { data: "AAAA", mimeType: "image/png" } }],
    });
    expect(result).toMatchObject({ ok: false, safetyBlocked: true });
  });

  it("still falls back when Gemini fails for a non-safety reason", async () => {
    const { result, called, thrown } = await runGeminiFirst("OTHER");
    expect(thrown[0]).not.toBeInstanceOf(ImageSafetyBlockError);
    expect(called).toHaveLength(2);
    expect(result).toMatchObject({ ok: true, model: "fal/flux-schnell" });
  });
});

const OPENAI_IMAGES_URL = "https://api.openai.com/v1/images/generations";
const IMAGE_ENV_VARS = [
  "OPENAI_API_KEY",
  "FAL_KEY",
  "GEMINI_API_KEY",
  "GOOGLE_GENAI_API_KEY",
  "GOOGLE_AI_API_KEY",
  "IMAGE_PROVIDER_ORDER",
  "MAX_IMAGE_COST_USD",
  "ENABLE_IMAGE_CACHE",
];

async function pngBase64(): Promise<string> {
  const png = await sharp({
    create: { width: 8, height: 8, channels: 3, background: "#ff00aa" },
  })
    .png()
    .toBuffer();
  return png.toString("base64");
}

function stubImageEnv(overrides: Record<string, string>) {
  for (const name of IMAGE_ENV_VARS) {
    vi.stubEnv(name, overrides[name] ?? "");
  }
  vi.stubEnv("ENABLE_COMEDY_DIRECTOR", overrides.ENABLE_COMEDY_DIRECTOR ?? "false");
}

function stubFetch(
  respond: (url: string, init?: RequestInit) => Response | Promise<Response>,
) {
  const fetchMock = vi.fn(
    async (input: string | URL | Request, init?: RequestInit) =>
      respond(input instanceof Request ? input.url : String(input), init),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function geminiCreditsDepleted() {
  return Response.json(
    { error: { code: 402, message: "Prepayment credits are depleted" } },
    { status: 402 },
  );
}

describe("OpenAI Flare adapter", () => {
  beforeEach(() => stubImageEnv({ OPENAI_API_KEY: "test-openai-key" }));

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("sends exactly the supported parameters and decodes base64 image data", async () => {
    const b64 = await pngBase64();
    const fetchMock = stubFetch(() =>
      Response.json({
        created: 1,
        data: [{ b64_json: b64 }],
        usage: { input_tokens: 100, output_tokens: 200, total_tokens: 300 },
      }),
    );

    const output = await generateWithOpenAI("a cat", "Draw");

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(OPENAI_IMAGES_URL);
    expect(JSON.parse(String(init?.body))).toEqual({
      model: "gpt-image-2.5-flare",
      prompt: expect.stringContaining("a cat"),
      n: 1,
      size: "1024x1024",
      quality: "low",
      output_format: "png",
    });
    expect(Buffer.from(output.imageBytes).toString("base64")).toBe(b64);
    expect(output.model).toBe("openai/gpt-image-2.5-flare");
    expect(output.estimatedCostUsd).toBeCloseTo((100 * 5 + 200 * 30) / 1e6, 10);
  });

  it("falls back to the catalog cost when usage is missing", async () => {
    const b64 = await pngBase64();
    stubFetch(() => Response.json({ created: 1, data: [{ b64_json: b64 }] }));

    expect((await generateWithOpenAI("a cat", "Draw")).estimatedCostUsd).toBe(0.007);
  });

  it("does not retry a failed request", async () => {
    const fetchMock = stubFetch(() =>
      Response.json({ error: { message: "upstream" } }, { status: 500 }),
    );

    await expect(generateWithOpenAI("a cat", "Draw")).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it.each([
    { code: "moderation_blocked", type: "image_generation_user_error" },
    { code: "content_policy_violation", type: "invalid_request_error" },
    { code: null, type: "image_generation_user_error" },
  ])("stops the fallback chain on safety error %j", async (error) => {
    stubFetch(() =>
      Response.json({ error: { message: "rejected", ...error } }, { status: 400 }),
    );
    const called: CanonicalImageModel[] = [];

    const result = await executeWithProviderFallback(
      ["openai/gpt-image-2.5-flare", "google/gemini-2.5-flash-image"],
      async (model) => {
        called.push(model);
        return await generateWithOpenAI("a cat", "Draw");
      },
    );

    expect(called).toEqual(["openai/gpt-image-2.5-flare"]);
    expect(result).toMatchObject({ ok: false, error: SAFETY_BLOCK_MESSAGE });
  });
});

describe("directed prompts", () => {
  const directedPrompt = "A cat at the DMV, exhausted, under fluorescent light.";

  beforeEach(() => stubImageEnv({ OPENAI_API_KEY: "o", FAL_KEY: "f", GEMINI_API_KEY: "g" }));

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it.each([
    ["OpenAI", generateWithOpenAI],
    ["Fal.ai", generateWithFal],
    ["Gemini", generateWithGoogle],
  ])("%s sends the directed scene verbatim and the deadpan fallback without one", async (_name, generateWith) => {
    const fetchMock = stubFetch(() => Response.json({}, { status: 500 }));

    await expect(generateWith("a cat", "Draw", { directedPrompt })).rejects.toThrow();
    await expect(generateWith("a cat", "Draw")).rejects.toThrow();

    const [directed, fallback] = fetchMock.mock.calls.map(([, init]) => String(init?.body));
    expect(directed).toContain(JSON.stringify(directedPrompt));
    expect(fallback).toContain(JSON.stringify(createEnhancedPrompt("Draw", "a cat")));
  });
});

describe("provider deadline and cooldown", () => {
  it("does not start a provider once the deadline has passed", async () => {
    const execute = vi.fn(async (model: CanonicalImageModel) => makeOutput(model));
    const result = await executeWithProviderFallback(["fal/flux-schnell"], execute, {
      signal: AbortSignal.abort(),
    });

    expect(execute).not.toHaveBeenCalled();
    expect(result.ok).toBe(false);
  });

  it.each([
    [Object.assign(new Error("Payment required"), { status: 402 }), true],
    [Object.assign(new Error("Unauthorized"), { status: 401 }), true],
    [Object.assign(new Error("Forbidden"), { status: 403 }), true],
    [Object.assign(new Error("429"), { status: 429, code: "insufficient_quota" }), true],
    [new Error('{"error":{"status":"RESOURCE_EXHAUSTED"}}'), true],
    [Object.assign(new Error("Server error"), { status: 500 }), false],
  ])("cools a provider down only for account-level failures (%s)", async (error, expected) => {
    const cooldown = new Set<CanonicalImageModel>();
    await executeWithProviderFallback(
      ["fal/flux-schnell"],
      async () => {
        throw error;
      },
      { cooldown },
    );
    expect(cooldown.has("fal/flux-schnell")).toBe(expected);
  });
});

describe("round image generation", () => {
  type Harness = TestConvex<typeof schema>;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  async function seedGeneratingRound(t: Harness, playerCount = 2) {
    const { roomId, playerIds } = await t.mutation(
      internal.__tests__.fixtures.createTestRoom,
      { playerCount },
    );
    return await t.run(async (ctx) => {
      const questionCardId = await ctx.db.insert("questionCards", {
        text: "Worst pet for an astronaut",
        isActive: true,
      });
      const roundId = await ctx.db.insert("rounds", {
        roomId,
        roundNumber: 1,
        questionCardId,
        status: "generating",
        startedAt: Date.now(),
        phaseEndTime: Date.now() + 30_000,
        generationExpectedCount: playerCount,
        generationCompletedCount: 0,
      });
      const promptIds: Id<"prompts">[] = [];
      for (const [index, playerId] of playerIds.entries()) {
        promptIds.push(
          await ctx.db.insert("prompts", {
            roundId,
            playerId,
            text: `a goldfish number ${index}`,
            submittedAt: Date.now(),
          }),
        );
      }
      return { roundId, promptIds };
    });
  }

  function createHarness(): Harness {
    const t = convexTest(schema);
    const { Convex } = globalThis as unknown as {
      Convex: {
        jsSyscall: (op: string, args: unknown) => Promise<unknown>;
        transactionManager: { isInTransaction: () => boolean };
      };
    };
    const { jsSyscall } = Convex;
    Convex.jsSyscall = async (op, args) => {
      while (op === "storage/storeBlob" && Convex.transactionManager.isInTransaction()) {
        await new Promise((resolve) => setImmediate(resolve));
      }
      return await jsSyscall(op, args);
    };
    return t;
  }

  function readAll(t: Harness) {
    return t.run(async (ctx) => ({
      images: await ctx.db.query("generatedImages").collect(),
      ledger: await ctx.db.query("generationLedger").collect(),
      blobs: await ctx.db.system.query("_storage").collect(),
    }));
  }

  function generate(t: Harness, roundId: Id<"rounds">) {
    return t.action(internal.generate.generate.generateDecoratedImages, { roundId });
  }

  it("succeeds through Flare with depleted Gemini credits and no FAL_KEY", async () => {
    stubImageEnv({ OPENAI_API_KEY: "openai", GEMINI_API_KEY: "gemini" });
    const b64 = await pngBase64();
    stubFetch((url) =>
      url === OPENAI_IMAGES_URL
        ? Response.json({ created: 1, data: [{ b64_json: b64 }] })
        : geminiCreditsDepleted(),
    );
    const t = createHarness();
    const { roundId } = await seedGeneratingRound(t);

    await t.action(internal.ai.generateAIImages, { roundId });

    const { images, ledger, blobs } = await readAll(t);
    expect(images).toHaveLength(2);
    expect(blobs).toHaveLength(2);
    for (const image of images) {
      expect(image.error).toBeUndefined();
      expect(image.metadata?.model).toBe("openai/gpt-image-2.5-flare");
    }
    expect(ledger).toHaveLength(2);
    for (const entry of ledger) {
      expect(entry).toMatchObject({
        status: "succeeded",
        provider: "openai",
        model: "openai/gpt-image-2.5-flare",
        estimatedCostUsd: 0.007,
      });
    }
  });

  it("stops calling a provider that returned 402 and bills the fallback model", async () => {
    stubImageEnv({
      OPENAI_API_KEY: "openai",
      GEMINI_API_KEY: "gemini",
      IMAGE_PROVIDER_ORDER: "google/gemini-2.5-flash-image,openai/gpt-image-2.5-flare",
    });
    const b64 = await pngBase64();
    const fetchMock = stubFetch((url) =>
      url === OPENAI_IMAGES_URL
        ? Response.json({ created: 1, data: [{ b64_json: b64 }] })
        : geminiCreditsDepleted(),
    );
    const t = createHarness();
    const { roundId } = await seedGeneratingRound(t, 8);

    expect(await generate(t, roundId)).toMatchObject({ succeeded: 8, failed: 0 });

    const urls = fetchMock.mock.calls.map(([url]) => String(url));
    expect(urls.filter((url) => url === OPENAI_IMAGES_URL)).toHaveLength(8);
    expect(urls.filter((url) => url !== OPENAI_IMAGES_URL)).toHaveLength(6);
    const { ledger } = await readAll(t);
    expect(new Set(ledger.map((entry) => entry.model))).toEqual(
      new Set(["openai/gpt-image-2.5-flare"]),
    );
  });

  it("directs each prompt with its own lens and never shares a cached image across lenses", async () => {
    stubImageEnv({ OPENAI_API_KEY: "openai", ENABLE_COMEDY_DIRECTOR: "true" });
    const b64 = await pngBase64();
    const fetchMock = stubFetch((url, init) => {
      if (url === OPENAI_IMAGES_URL) {
        return Response.json({ created: 1, data: [{ b64_json: b64 }] });
      }
      const system = JSON.parse(String(init?.body)).messages[0].content;
      const content = system.includes("WikiHow") ? "WikiHow goldfish." : "Courtroom goldfish.";
      return Response.json({ choices: [{ message: { content } }] });
    });
    const imagePrompts = () =>
      fetchMock.mock.calls
        .filter(([url]) => String(url) === OPENAI_IMAGES_URL)
        .map(([, init]) => JSON.parse(String(init?.body)).prompt);
    const t = createHarness();
    const seedRound = async (lenses: ComedyLens[]) => {
      const { roundId, promptIds } = await seedGeneratingRound(t);
      await t.run(async (ctx) => {
        for (const [index, lens] of lenses.entries()) {
          await ctx.db.patch(promptIds[index], { text: "a goldfish", lens });
        }
      });
      return roundId;
    };

    const first = await generate(t, await seedRound(["wikihow", "courtroom"]));
    expect(first).toMatchObject({ succeeded: 2, cacheHits: 0 });
    expect(imagePrompts().sort()).toEqual(["Courtroom goldfish.", "WikiHow goldfish."]);

    const second = await generate(t, await seedRound(["wikihow", "museum_oil"]));
    expect(second).toMatchObject({ succeeded: 2, cacheHits: 1 });
    expect(imagePrompts()).toHaveLength(3);
  });

  it("still delivers images when the director fails", async () => {
    stubImageEnv({ OPENAI_API_KEY: "openai", ENABLE_COMEDY_DIRECTOR: "true" });
    const b64 = await pngBase64();
    stubFetch((url) =>
      url === OPENAI_IMAGES_URL
        ? Response.json({ created: 1, data: [{ b64_json: b64 }] })
        : Response.json({ error: { message: "down" } }, { status: 500 }),
    );
    const t = createHarness();
    const { roundId } = await seedGeneratingRound(t);
    expect(await generate(t, roundId)).toMatchObject({ succeeded: 2, failed: 0 });
  });

  it("runs testGeneration through the deadpan pipeline with a lens and card", async () => {
    stubImageEnv({ OPENAI_API_KEY: "openai" });
    const b64 = await pngBase64();
    const fetchMock = stubFetch(() =>
      Response.json({ created: 1, data: [{ b64_json: b64 }] }),
    );
    const t = createHarness();

    const result = await t.action(internal.generate.generate.testGeneration, {
      prompt: "a goose",
      questionText: "Security camera footage of",
      lens: "museum_oil",
    });

    expect(result.success).toBe(true);
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).prompt).toBe(
      createEnhancedPrompt("Security camera footage of", "a goose", "museum_oil"),
    );
  });

  it("reserves nothing and reports a configuration failure when no provider is available", async () => {
    stubImageEnv({});
    const fetchMock = stubFetch(() => new Response(null, { status: 500 }));
    const t = createHarness();
    const { roundId } = await seedGeneratingRound(t);

    await t.action(internal.ai.generateAIImages, { roundId });

    const { images, ledger } = await readAll(t);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(ledger).toEqual([]);
    expect(images.map((image) => image.error)).toEqual(
      Array(2).fill(NO_PROVIDERS_AVAILABLE_MESSAGE),
    );
    expect((await t.run((ctx) => ctx.db.get(roundId)))?.generationError).toBe(
      NO_PROVIDERS_AVAILABLE_MESSAGE,
    );
  });

  it("records a failed ledger entry and hides provider details from players", async () => {
    stubImageEnv({ OPENAI_API_KEY: "openai", GEMINI_API_KEY: "gemini" });
    stubFetch(() => Response.json({ error: { message: "secret detail" } }, { status: 500 }));
    const t = createHarness();
    const { roundId } = await seedGeneratingRound(t);

    expect(await generate(t, roundId)).toMatchObject({ succeeded: 0, failed: 2 });

    const { images, ledger } = await readAll(t);
    expect(images.map((image) => image.error)).toEqual(
      Array(2).fill(IMAGE_GENERATION_FAILED_MESSAGE),
    );
    expect(ledger.map(({ status, model }) => ({ status, model }))).toEqual(
      Array(2).fill({ status: "failed", model: "google/gemini-2.5-flash-image" }),
    );
  });

  it("discards an image that arrives after the generating phase ended", async () => {
    stubImageEnv({ OPENAI_API_KEY: "openai" });
    const b64 = await pngBase64();
    const t = createHarness();
    const { roundId } = await seedGeneratingRound(t);
    stubFetch(async () => {
      await t.run((ctx) => ctx.db.patch(roundId, { status: "voting" }));
      return Response.json({ created: 1, data: [{ b64_json: b64 }] });
    });

    expect(await generate(t, roundId)).toMatchObject({ succeeded: 0, failed: 2 });

    const { images, ledger, blobs } = await readAll(t);
    expect(images).toEqual([]);
    expect(blobs).toEqual([]);
    expect(ledger.every((entry) => entry.status === "failed")).toBe(true);
  });

  it("keeps cached storage when a late cache hit is rejected", async () => {
    const t = convexTest(schema);
    const { roundId, promptIds } = await seedGeneratingRound(t);
    const storageId = await t.run(async (ctx) => {
      await ctx.db.patch(roundId, { status: "results" });
      return await ctx.storage.store(new Blob(["webp"]));
    });

    const stored = await t.mutation(internal.game.storeGeneratedImage, {
      promptId: promptIds[0],
      imageUrl: "https://example.com/cached.webp",
      storageId,
      metadata: {
        model: "fal/flux-schnell",
        timestamp: Date.now(),
        generatedAt: Date.now(),
        cacheHit: true,
      },
    });
    await t.mutation(internal.game.storeImageError, {
      promptId: promptIds[1],
      error: "late",
    });

    const { images, blobs } = await readAll(t);
    expect(stored).toBe(false);
    expect(images).toEqual([]);
    expect(blobs).toHaveLength(1);
  });
});
