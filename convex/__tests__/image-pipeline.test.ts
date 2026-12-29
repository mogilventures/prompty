// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Id } from "../_generated/dataModel";
import {
  computeImageCacheKey,
  DEFAULT_PROVIDER_ORDER,
  executeWithProviderFallback,
  getProviderModelsStatus,
  ImageSafetyBlockError,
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

function fakeStorageId(label: string): Id<"_storage"> {
  return `storage_${label}` as Id<"_storage">;
}

function makeOutput(model: CanonicalImageModel): ProviderGenerationOutput {
  const provider = model.startsWith("google/")
    ? "google"
    : model.startsWith("fal/")
      ? "fal"
      : "openai";
  const cost =
    provider === "fal" ? 0.003 : provider === "google" ? 0.039 : 0.04;
  return {
    url: `https://storage.example/${provider}.webp`,
    storageId: fakeStorageId(provider),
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
    expect(normalizeImageModel("openai/dall-e-3")).toBe("openai/dall-e-3");
    expect(normalizeImageModel("openai/gpt-4o-vision-edit")).toBe(
      "openai/gpt-4o-vision-edit",
    );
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
      "openai/dall-e-3",
      "fal/flux-schnell",
      "google/gemini-2.5-flash-image",
    ]);
  });

  it("defaults to Flux first and leaves dall-e-3 out of the chain", () => {
    expect(DEFAULT_PROVIDER_ORDER).toEqual([
      "fal/flux-schnell",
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
      ["google/gemini-2.5-flash-image", "fal/flux-schnell", "openai/dall-e-3"],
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
});

describe("Fal.ai Flux Schnell adapter via injected fetch seam", () => {
  it("sends the expected Flux Schnell request, downloads image, converts to WebP, and stores it", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fakeWebp = Buffer.from("RIFFxxxxWEBPtest");
    const storedBlobs: Blob[] = [];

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
      {
        storage: {
          store: async (blob) => {
            storedBlobs.push(blob);
            return fakeStorageId("fal_1");
          },
          getUrl: async () => "https://convex.storage/fal_1.webp",
        },
      },
      "a golden retriever DJing at a disco",
      "Show what happens when",
      {
        apiKey: "fal-secret-key",
        fetchFn,
        convertToWebp: async () => fakeWebp,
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

    expect(storedBlobs).toHaveLength(1);
    expect(storedBlobs[0].type).toBe("image/webp");

    expect(output).toEqual({
      url: "https://convex.storage/fal_1.webp",
      storageId: fakeStorageId("fal_1"),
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
        {
          storage: {
            store: async () => fakeStorageId("unused"),
            getUrl: async () => "https://unused",
          },
        },
        "a cat",
        "Draw",
        {
          apiKey: secretKey,
          fetchFn,
          convertToWebp: async (buf) => buf,
        },
      ),
    ).rejects.toThrow(/Fal\.ai API error \(429\)/);

    try {
      await generateWithFal(
        {
          storage: {
            store: async () => fakeStorageId("unused"),
            getUrl: async () => "https://unused",
          },
        },
        "a cat",
        "Draw",
        {
          apiKey: secretKey,
          fetchFn,
          convertToWebp: async (buf) => buf,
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

  async function runGeminiFirst(finishReason: string) {
    vi.stubEnv("GEMINI_API_KEY", "test-gemini-key");
    const fetchMock = vi.fn(async () =>
      Response.json({ candidates: [{ finishReason }] }),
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
          return await generateWithGoogle(
            {
              storage: {
                store: async () => fakeStorageId("unused"),
                getUrl: async () => null,
              },
            },
            "a cat",
            "Draw",
          );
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

  it("still falls back when Gemini fails for a non-safety reason", async () => {
    const { result, called, thrown } = await runGeminiFirst("OTHER");
    expect(thrown[0]).not.toBeInstanceOf(ImageSafetyBlockError);
    expect(called).toHaveLength(2);
    expect(result).toMatchObject({ ok: true, model: "fal/flux-schnell" });
  });
});
