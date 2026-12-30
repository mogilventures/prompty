import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startVoicePlayback } from "../voicePlayback";

const synth = { speak: vi.fn(), cancel: vi.fn() };

function fakeAudio(play: () => Promise<void> = async () => {}) {
  return {
    src: "",
    currentTime: 3,
    readyState: 4,
    load: vi.fn(),
    removeAttribute: vi.fn(),
    onerror: null as (() => void) | null,
    play: vi.fn(play),
    pause: vi.fn(),
  };
}

function start(audio: ReturnType<typeof fakeAudio> | undefined, audioUrl?: string) {
  const onAudioError = vi.fn();
  const stop = startVoicePlayback({
    audio: audio as unknown as HTMLAudioElement | undefined,
    audioUrl,
    lines: ["one", "two"],
    onAudioError,
  });
  return { stop, onAudioError };
}

const spoken = () => synth.speak.mock.calls.map(([utterance]) => utterance.text);

beforeEach(() => {
  synth.speak.mockReset();
  synth.cancel.mockReset();
  class Utterance {
    constructor(public text: string) {}
  }
  vi.stubGlobal("window", { speechSynthesis: synth, SpeechSynthesisUtterance: Utterance });
  vi.stubGlobal("SpeechSynthesisUtterance", Utterance);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("voice playback", () => {
  it("prefers the studio clip over the browser voice", async () => {
    const audio = fakeAudio();
    start(audio, "https://example.com/roast.mp3");
    await Promise.resolve();

    expect(audio.src).toBe("https://example.com/roast.mp3");
    expect(audio.play).toHaveBeenCalledOnce();
    expect(spoken()).toEqual([]);
  });

  it("uses the browser voice without a clip", () => {
    const audio = fakeAudio();
    start(audio);

    expect(audio.play).not.toHaveBeenCalled();
    expect(spoken()).toEqual(["one", "two"]);
  });

  it("falls back once when the clip both errors and rejects", async () => {
    const audio = fakeAudio(() => Promise.reject(new Error("decode")));
    const { onAudioError } = start(audio, "https://example.com/roast.mp3");
    audio.onerror?.();
    await vi.waitFor(() => expect(spoken()).toEqual(["one", "two"]));
    await Promise.resolve();

    expect(spoken()).toEqual(["one", "two"]);
    expect(onAudioError).toHaveBeenCalledOnce();
  });

  it("stops everything and never falls back once stopped", async () => {
    let reject = (_error: Error) => {};
    const audio = fakeAudio(() => new Promise((_resolve, fail) => (reject = fail)));
    const { stop, onAudioError } = start(audio, "https://example.com/roast.mp3");

    stop();
    reject(new Error("AbortError"));
    await new Promise((resolve) => setTimeout(resolve));

    expect(audio.pause).toHaveBeenCalledOnce();
    expect(audio.currentTime).toBe(0);
    expect(audio.removeAttribute).toHaveBeenCalledWith("src");
    expect(audio.load).toHaveBeenCalledOnce();
    expect(audio.onerror).toBeNull();
    expect(synth.cancel).toHaveBeenCalled();
    expect(spoken()).toEqual([]);
    expect(onAudioError).not.toHaveBeenCalled();
  });

  it("does not rewind a clip that never loaded", () => {
    const audio = { ...fakeAudio(), readyState: 0 };
    start(audio, "https://example.com/roast.mp3").stop();

    expect(audio.currentTime).toBe(3);
    expect(synth.cancel).toHaveBeenCalledOnce();
  });

  it("silences the browser voice even when rewinding throws", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const audio = Object.defineProperty(fakeAudio(), "currentTime", {
      set() {
        throw new Error("InvalidStateError");
      },
    });
    start(audio, "https://example.com/roast.mp3").stop();

    expect(audio.load).toHaveBeenCalledOnce();
    expect(synth.cancel).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it("uses the browser voice where audio elements do not exist", () => {
    const { stop, onAudioError } = start(undefined, "https://example.com/roast.mp3");

    expect(spoken()).toEqual(["one", "two"]);
    expect(onAudioError).toHaveBeenCalledOnce();
    expect(stop).not.toThrow();
  });
});
