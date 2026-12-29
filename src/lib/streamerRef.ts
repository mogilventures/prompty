export const STREAMER_REF_KEY = "prompty-ref";

export function readStreamerRef(search: string): string | null {
  const ref = new URLSearchParams(search).get("ref");
  return ref && /^[\w-]{1,32}$/.test(ref) ? ref : null;
}

export function persistStreamerRef(search: string): void {
  const ref = readStreamerRef(search);
  if (!ref) return;
  try {
    localStorage.setItem(STREAMER_REF_KEY, ref);
  } catch (error) {
    console.warn("Could not save streamer ref", error);
  }
}
