// ── The Eye hand-off ─────────────────────────────────────────────────────────
// Eye (a Chrome extension) opens /?from=eye#eye=<nonce> and hands this page media and a brief:
//   1. this page posts {type:"animate:ready", v:1} once, when the composer can take files;
//   2. Eye's content script posts {type:"eye:animate", v:1, nonce, brief, files} to this window;
//   3. this page takes the first such message carrying the address's nonce (and only that one),
//      builds a film from it, and replies {type:"animate:accepted", v:1, filmId} or
//      {type:"animate:refused", v:1, reason}.
// Everything here is plain messaging; the Studio decides what taking the files means.

export type EyeRefusal = "sign-in" | "too-big" | "no-files" | "busy" | "error";
export type EyeDelivery = { brief: string; files: File[] };
export type EyeReply = { filmId: string } | { refused: EyeRefusal };

// What one hand-off may carry: no more than a drop sensibly holds, and no file larger than the
// composer opens (the cap it puts on an archive).
export const EYE_MAX_FILES = 20;
export const EYE_MAX_BYTES = 300_000_000;

// The window, as far as the hand-off uses it (a test passes its own).
export interface EyeWindow {
  location: { origin: string };
  postMessage(message: unknown, targetOrigin: string): void;
  addEventListener(type: "message", fn: (e: MessageEvent) => void): void;
  removeEventListener(type: "message", fn: (e: MessageEvent) => void): void;
}

// The nonce of an Eye hand-off (24 hex characters), when the address is one: ?from=eye#eye=<nonce>.
export function eyeNonce(href: string): string | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (url.searchParams.get("from") !== "eye") return null;
  const nonce = new URLSearchParams(url.hash.slice(1)).get("eye");
  return nonce && /^[0-9a-f]{24}$/i.test(nonce) ? nonce : null;
}

// The address with the hand-off taken out of it (?from=eye and the #eye=… hash), as a path to replaceState to.
export function withoutEye(href: string): string {
  const url = new URL(href);
  url.searchParams.delete("from");
  const hash = new URLSearchParams(url.hash.slice(1));
  hash.delete("eye");
  const rest = hash.toString();
  return url.pathname + url.search + (rest ? `#${rest}` : "");
}

// A delivery as sent, checked: the brief (empty when there's none) and the files, or why it can't be taken.
export function readDelivery(data: { brief?: unknown; files?: unknown }): EyeDelivery | { refused: EyeRefusal } {
  const brief = typeof data.brief === "string" ? data.brief.trim() : "";
  const files = Array.isArray(data.files) ? data.files.filter((f): f is File => typeof File !== "undefined" && f instanceof File) : [];
  if (!files.length && !brief) return { refused: "no-files" };
  if (files.length > EYE_MAX_FILES || files.some((f) => f.size > EYE_MAX_BYTES)) return { refused: "too-big" };
  return { brief, files };
}

// Whether the page posted `animate:ready` and took a delivery: kept by the caller for the page's whole life,
// so a listener set up again (a remount) neither says it's ready twice nor takes a second delivery.
export type EyeOnce = { ready: boolean; taken: boolean };

// Listens for Eye's delivery carrying `nonce`, says the page is ready, and answers the one delivery it takes
// with what `take` made of it. `done` runs once the answer is posted. Returns the cleanup.
export function listenForEye(win: EyeWindow, nonce: string, take: (d: EyeDelivery) => Promise<EyeReply>, once: EyeOnce, done?: () => void): () => void {
  const post = (message: Record<string, unknown>) => win.postMessage({ ...message, v: 1 }, win.location.origin);
  const onMessage = (e: MessageEvent) => {
    // Only this page's own window, at its own origin (Eye's content script posts there), with the nonce
    // Eye put in the address: no other page or frame can start a build.
    if (once.taken || e.source !== win || e.origin !== win.location.origin) return;
    const data = e.data as { type?: unknown; v?: unknown; nonce?: unknown; brief?: unknown; files?: unknown } | null;
    if (!data || typeof data !== "object" || data.type !== "eye:animate" || data.v !== 1 || data.nonce !== nonce) return;
    once.taken = true;
    const read = readDelivery(data);
    void ("refused" in read ? Promise.resolve(read) : take(read).catch((): EyeReply => ({ refused: "error" }))).then((r) => {
      post("filmId" in r ? { type: "animate:accepted", filmId: r.filmId } : { type: "animate:refused", reason: r.refused });
      done?.();
    });
  };
  win.addEventListener("message", onMessage);
  if (!once.ready) {
    once.ready = true;
    post({ type: "animate:ready" });
  }
  return () => win.removeEventListener("message", onMessage);
}
