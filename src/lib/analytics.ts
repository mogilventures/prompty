import type { Attribution } from "../../convex/lib/events";

const ANON_ID_KEY = "prompty:anon-id";
const SOURCE_KEY = "prompty:first-touch-source";
const MAX_SOURCE_LENGTH = 64;
const DIRECT_SOURCE = "direct";

const memoryStore = new Map<string, string>();

function readValue(key: string): string | undefined {
  try {
    return localStorage.getItem(key) ?? memoryStore.get(key);
  } catch {
    return memoryStore.get(key);
  }
}

function writeValue(key: string, value: string): void {
  memoryStore.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {
    return;
  }
}

function createAnonId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export function getAnonId(): string {
  const existing = readValue(ANON_ID_KEY);
  if (existing) {
    return existing;
  }
  const anonId = createAnonId();
  writeValue(ANON_ID_KEY, anonId);
  return anonId;
}

export function captureFirstTouch(search: string): void {
  if (readValue(SOURCE_KEY)) {
    return;
  }
  const params = new URLSearchParams(search);
  const source =
    params.get("utm_source")?.trim() ||
    params.get("from")?.trim() ||
    DIRECT_SOURCE;
  writeValue(SOURCE_KEY, source.slice(0, MAX_SOURCE_LENGTH));
}

export function getAttribution(): Attribution {
  return { anonId: getAnonId(), source: readValue(SOURCE_KEY) };
}
