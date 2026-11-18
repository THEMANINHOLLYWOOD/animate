import { describe, expect, it, vi } from "vitest";
import { EYE_MAX_BYTES, EYE_MAX_FILES, type EyeDelivery, type EyeOnce, type EyeReply, type EyeWindow, eyeNonce, listenForEye, readDelivery, withoutEye } from "./eye";

const ORIGIN = "https://animate.inchipala.com";
const NONCE = "0123456789abcdef01234567";

// A window as the hand-off sees it. Like a real one, what it posts comes back to its own listeners
// a moment later, so the page's own replies pass through the listener too.
class FakeWindow implements EyeWindow {
  location = { origin: ORIGIN };
  posted: unknown[] = [];
  private listeners = new Set<(e: MessageEvent) => void>();
  postMessage(message: unknown, targetOrigin: string) {
    expect(targetOrigin).toBe(ORIGIN);
    this.posted.push(message);
    queueMicrotask(() => this.deliver(message));
  }
  addEventListener(_type: "message", fn: (e: MessageEvent) => void) {
    this.listeners.add(fn);
  }
  removeEventListener(_type: "message", fn: (e: MessageEvent) => void) {
    this.listeners.delete(fn);
  }
  get listening() {
    return this.listeners.size;
  }
  deliver(data: unknown, from: { source?: unknown; origin?: string } = {}) {
    const e = { data, source: "source" in from ? from.source : this, origin: from.origin ?? ORIGIN } as unknown as MessageEvent;
    for (const fn of [...this.listeners]) fn(e);
  }
  replies() {
    return this.posted.filter((m) => (m as { type: string }).type !== "animate:ready");
  }
}

const settle = () => new Promise((r) => setTimeout(r, 0));
const picture = () => new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "shot.png", { type: "image/png" });
const delivery = (more: Record<string, unknown> = {}) => ({ type: "eye:animate", v: 1, nonce: NONCE, brief: "A kettle boils", files: [picture()], ...more });

function setup(take: (d: EyeDelivery) => Promise<EyeReply> = async () => ({ filmId: "film-1" }), once: EyeOnce = { ready: false, taken: false }) {
  const win = new FakeWindow();
  const taken = vi.fn(take);
  const done = vi.fn();
  const stop = listenForEye(win, NONCE, taken, once, done);
  return { win, take: taken, done, stop, once };
}

describe("eyeNonce", () => {
  it("reads the nonce of an Eye hand-off", () => {
    expect(eyeNonce(`${ORIGIN}/?from=eye#eye=${NONCE}`)).toBe(NONCE);
    expect(eyeNonce(`${ORIGIN}/?film=abc&from=eye#eye=${NONCE}&x=1`)).toBe(NONCE);
  });

  it("is null for any other address", () => {
    for (const href of [
      `${ORIGIN}/`,
      `${ORIGIN}/#eye=${NONCE}`,
      `${ORIGIN}/?from=elsewhere#eye=${NONCE}`,
      `${ORIGIN}/?from=eye`,
      `${ORIGIN}/?from=eye#eye=${NONCE.slice(1)}`,
      `${ORIGIN}/?from=eye#eye=${NONCE}0`,
      `${ORIGIN}/?from=eye#eye=${"z".repeat(24)}`,
      "not a url",
    ])
      expect(eyeNonce(href)).toBeNull();
  });
});

describe("withoutEye", () => {
  it("takes the hand-off out of the address and keeps the rest", () => {
    expect(withoutEye(`${ORIGIN}/?from=eye#eye=${NONCE}`)).toBe("/");
    expect(withoutEye(`${ORIGIN}/?film=abc&from=eye#eye=${NONCE}&x=1`)).toBe("/?film=abc#x=1");
  });
});

describe("readDelivery", () => {
  it("keeps the brief (trimmed) and the files", () => {
    const f = picture();
    expect(readDelivery({ brief: "  A kettle boils \n", files: [f] })).toEqual({ brief: "A kettle boils", files: [f] });
    expect(readDelivery({ files: [f] })).toEqual({ brief: "", files: [f] });
    expect(readDelivery({ brief: "Just a brief", files: [] })).toEqual({ brief: "Just a brief", files: [] });
  });

  it("drops what isn't a file", () => {
    const f = picture();
    expect(readDelivery({ brief: "", files: [f, "shot.png", { name: "x" }, null] })).toEqual({ brief: "", files: [f] });
  });

  it("refuses a delivery with nothing to build from", () => {
    for (const d of [{}, { brief: "", files: [] }, { brief: "   ", files: "shot.png" }, { brief: 7, files: [null] }]) expect(readDelivery(d)).toEqual({ refused: "no-files" });
  });

  it("refuses one too large to take", () => {
    expect(readDelivery({ files: Array.from({ length: EYE_MAX_FILES + 1 }, picture) })).toEqual({ refused: "too-big" });
    const huge = Object.defineProperty(picture(), "size", { value: EYE_MAX_BYTES + 1 });
    expect(readDelivery({ files: [picture(), huge] })).toEqual({ refused: "too-big" });
    expect(readDelivery({ files: Array.from({ length: EYE_MAX_FILES }, picture) })).not.toHaveProperty("refused");
  });
});

describe("listenForEye", () => {
  it("says the page is ready, once", async () => {
    const { win, stop, once } = setup();
    expect(win.posted).toEqual([{ type: "animate:ready", v: 1 }]);
    // Set up again (a remount): still listening, but it doesn't say so twice.
    stop();
    const again = listenForEye(win, NONCE, async () => ({ filmId: "x" }), once);
    await settle();
    expect(win.posted).toEqual([{ type: "animate:ready", v: 1 }]);
    expect(win.listening).toBe(1);
    again();
    expect(win.listening).toBe(0);
  });

  it("takes the delivery carrying the nonce and answers with the film", async () => {
    const { win, take, done } = setup();
    const d = delivery();
    win.deliver(d);
    await settle();
    expect(take).toHaveBeenCalledTimes(1);
    expect(take).toHaveBeenCalledWith({ brief: "A kettle boils", files: d.files });
    expect(win.replies()).toEqual([{ type: "animate:accepted", v: 1, filmId: "film-1" }]);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("ignores a delivery with the wrong nonce, or none", async () => {
    const { win, take, done } = setup();
    win.deliver(delivery({ nonce: "ffffffffffffffffffffffff" }));
    win.deliver(delivery({ nonce: undefined }));
    win.deliver(delivery({ nonce: NONCE.toUpperCase() }));
    await settle();
    expect(take).not.toHaveBeenCalled();
    expect(win.replies()).toEqual([]);
    expect(done).not.toHaveBeenCalled();
    // The right one still gets through afterwards.
    win.deliver(delivery());
    await settle();
    expect(take).toHaveBeenCalledTimes(1);
    expect(win.replies()).toEqual([{ type: "animate:accepted", v: 1, filmId: "film-1" }]);
  });

  it("ignores messages from another window or origin, and ones that aren't a delivery", async () => {
    const { win, take } = setup();
    win.deliver(delivery(), { source: {} });
    win.deliver(delivery(), { source: null });
    win.deliver(delivery(), { origin: "https://evil.example" });
    win.deliver({ ...delivery(), type: "eye:other" });
    win.deliver({ ...delivery(), v: 2 });
    win.deliver(null);
    win.deliver("eye:animate");
    await settle();
    expect(take).not.toHaveBeenCalled();
    expect(win.replies()).toEqual([]);
  });

  it("takes only the first delivery", async () => {
    let n = 0;
    const { win, take, done } = setup(async () => ({ filmId: `film-${++n}` }));
    win.deliver(delivery());
    win.deliver(delivery({ brief: "Another" }));
    await settle();
    win.deliver(delivery({ brief: "A third" }));
    await settle();
    expect(take).toHaveBeenCalledTimes(1);
    expect(win.replies()).toEqual([{ type: "animate:accepted", v: 1, filmId: "film-1" }]);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("takes only the first delivery across a remount", async () => {
    const first = setup();
    first.win.deliver(delivery());
    await settle();
    first.stop();
    const take = vi.fn(async () => ({ filmId: "again" }));
    listenForEye(first.win, NONCE, take, first.once);
    first.win.deliver(delivery());
    await settle();
    expect(take).not.toHaveBeenCalled();
    expect(first.win.replies()).toEqual([{ type: "animate:accepted", v: 1, filmId: "film-1" }]);
  });

  it("refuses a delivery with nothing in it, without asking the page", async () => {
    const { win, take, done } = setup();
    win.deliver(delivery({ brief: "", files: [] }));
    await settle();
    expect(take).not.toHaveBeenCalled();
    expect(win.replies()).toEqual([{ type: "animate:refused", v: 1, reason: "no-files" }]);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("refuses a delivery too large to take", async () => {
    const { win, take } = setup();
    win.deliver(delivery({ files: Array.from({ length: EYE_MAX_FILES + 1 }, picture) }));
    await settle();
    expect(take).not.toHaveBeenCalled();
    expect(win.replies()).toEqual([{ type: "animate:refused", v: 1, reason: "too-big" }]);
  });

  it("passes on the page's own refusal", async () => {
    for (const reason of ["busy", "sign-in", "no-files"] as const) {
      const { win, done } = setup(async () => ({ refused: reason }));
      win.deliver(delivery());
      await settle();
      expect(win.replies()).toEqual([{ type: "animate:refused", v: 1, reason }]);
      expect(done).toHaveBeenCalledTimes(1);
    }
  });

  it("refuses with an error when taking the files fails", async () => {
    const { win, done } = setup(async () => {
      throw new Error("decoder crashed");
    });
    win.deliver(delivery());
    await settle();
    expect(win.replies()).toEqual([{ type: "animate:refused", v: 1, reason: "error" }]);
    expect(done).toHaveBeenCalledTimes(1);
  });
});
