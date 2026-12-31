import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const oscillators: Array<{ type: string; start: ReturnType<typeof vi.fn> }> = [];
const contexts: FakeAudioContext[] = [];
let initialState: AudioContextState;

function param() {
  return { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() };
}

class FakeAudioContext {
  state = initialState;
  currentTime = 0;
  destination = {};
  resume = vi.fn(async () => {
    this.state = "running";
  });
  constructor() {
    contexts.push(this);
  }
  createGain() {
    return { gain: param(), connect: vi.fn() };
  }
  createOscillator() {
    const oscillator = {
      type: "",
      frequency: param(),
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
    };
    oscillators.push(oscillator);
    return oscillator;
  }
}

async function loadAudio({ reducedMotion = false } = {}) {
  vi.stubGlobal("window", { matchMedia: () => ({ matches: reducedMotion }) });
  const { playGameSfx } = await import("../gameSfx");
  const { setAudioMuted, isAudioMuted } = await import("../audioPrefs");
  return { playGameSfx, setAudioMuted, isAudioMuted };
}

beforeEach(() => {
  vi.resetModules();
  oscillators.length = 0;
  contexts.length = 0;
  initialState = "running";
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
  vi.stubGlobal("AudioContext", FakeAudioContext);
});

afterEach(() => vi.unstubAllGlobals());

describe("playGameSfx", () => {
  it("creates one audio context lazily and reuses it", async () => {
    const { playGameSfx } = await loadAudio();
    expect(contexts).toHaveLength(0);

    playGameSfx("pop");
    playGameSfx("tick");

    expect(contexts).toHaveLength(1);
    expect(oscillators).toHaveLength(2);
    expect(oscillators[0].start).toHaveBeenCalledOnce();
  });

  it("layers four notes for the winner chord", async () => {
    const { playGameSfx } = await loadAudio();
    playGameSfx("chord");
    expect(oscillators).toHaveLength(4);
  });

  it("stays silent while muted and plays again once unmuted", async () => {
    const { playGameSfx, setAudioMuted } = await loadAudio();
    setAudioMuted(true);
    playGameSfx("pop");
    expect(contexts).toHaveLength(0);

    setAudioMuted(false);
    playGameSfx("pop");
    expect(oscillators).toHaveLength(1);
  });

  it("stays silent when reduced motion is preferred", async () => {
    const { playGameSfx } = await loadAudio({ reducedMotion: true });
    playGameSfx("whoosh");
    expect(contexts).toHaveLength(0);
  });

  it("resumes a suspended context before playing", async () => {
    initialState = "suspended";
    vi.stubGlobal("navigator", { userActivation: { isActive: true } });
    const { playGameSfx } = await loadAudio();
    playGameSfx("pop");
    expect(oscillators).toHaveLength(0);
    await vi.waitFor(() => expect(oscillators).toHaveLength(1));
  });

  it("does not queue sounds before the player has touched the page", async () => {
    initialState = "suspended";
    vi.stubGlobal("navigator", { userActivation: { isActive: false } });
    const { playGameSfx } = await loadAudio();
    playGameSfx("tick");
    expect(contexts[0].resume).not.toHaveBeenCalled();
  });

  it("does nothing without Web Audio support", async () => {
    vi.stubGlobal("AudioContext", undefined);
    const { playGameSfx } = await loadAudio();
    expect(() => playGameSfx("pop")).not.toThrow();
  });
});

describe("audio preference", () => {
  it("keeps the mute choice when storage is blocked", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const blocked = () => {
      throw new Error("blocked");
    };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });
    const { setAudioMuted, isAudioMuted } = await loadAudio();
    setAudioMuted(true);
    expect(isAudioMuted()).toBe(true);
    warn.mockRestore();
  });
});
