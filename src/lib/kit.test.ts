import { describe, expect, it } from "vitest";
import { makeKit } from "./kit";

const kit = makeKit(1920, 1080, { serif: "serif", sans: "sans-serif", mono: "monospace" });

describe("glide: a smooth path through keyframes", () => {
  const ks: [number, number][] = [[0, 0], [0.5, 100], [1, 300]];
  it("passes through every key and holds outside them", () => {
    expect(kit.glide(-1, ks)).toBe(0);
    expect(kit.glide(0, ks)).toBe(0);
    expect(kit.glide(0.5, ks)).toBeCloseTo(100, 6);
    expect(kit.glide(1, ks)).toBe(300);
    expect(kit.glide(2, ks)).toBe(300);
  });
  it("keeps moving through a middle key instead of stopping on it", () => {
    const v = (kit.glide(0.501, ks) - kit.glide(0.499, ks)) / 0.002;
    expect(v).toBeGreaterThan(100);
  });
  it("starts and ends at rest", () => {
    expect(Math.abs(kit.glide(0.001, ks) - 0) / 0.001).toBeLessThan(5);
    expect(Math.abs(300 - kit.glide(0.999, ks)) / 0.001).toBeLessThan(15);
  });
  it("never overshoots its keys", () => {
    const up: [number, number][] = [[0, 0], [0.1, 0], [0.2, 1], [0.9, 1], [1, 5]];
    for (let i = 0; i <= 1000; i++) {
      const p = i / 1000, y = kit.glide(p, up);
      expect(y).toBeGreaterThanOrEqual(-1e-9);
      expect(y).toBeLessThanOrEqual(5 + 1e-9);
      if (p >= 0.2 && p <= 0.9) expect(y).toBeCloseTo(1, 6);
      if (p <= 0.1) expect(y).toBeCloseTo(0, 6);
    }
  });
  it("is continuous in speed across a key", () => {
    const ks2: [number, number][] = [[0, 0], [0.3, 40], [0.7, 90], [1, 200]];
    const v = (p: number) => (kit.glide(p + 1e-4, ks2) - kit.glide(p - 1e-4, ks2)) / 2e-4;
    for (const k of [0.3, 0.7]) expect(Math.abs(v(k - 2e-4) - v(k + 2e-4)) / v(k)).toBeLessThan(0.02);
  });
  it("moves arrays together", () => {
    const a = kit.glide(0.25, [[0, [0, 10, 1]], [0.5, [100, 10, 2]], [1, [300, 50, 2]]]) as number[];
    expect(a).toHaveLength(3);
    expect(a[0]).toBeGreaterThan(0);
    expect(a[0]).toBeLessThan(100);
    expect(a[1]).toBeCloseTo(10, 6);
  });
});

describe("camera at: a world point held at the frame centre", () => {
  it("puts the point it looks at in the middle of the frame", () => {
    const calls: string[] = [];
    let m = [1, 0, 0, 1, 0, 0];
    const mul = (n: number[]) => {
      const [a, b, c, d, e, f] = m;
      m = [a * n[0] + c * n[1], b * n[0] + d * n[1], a * n[2] + c * n[3], b * n[2] + d * n[3], a * n[4] + c * n[5] + e, b * n[4] + d * n[5] + f];
    };
    const ctx = {
      save: () => calls.push("save"),
      restore: () => calls.push("restore"),
      translate: (x: number, y: number) => mul([1, 0, 0, 1, x, y]),
      scale: (x: number, y: number) => mul([x, 0, 0, y, 0, 0]),
      rotate: (r: number) => mul([Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]),
    } as unknown as CanvasRenderingContext2D;
    let at = [0, 0];
    kit.camera(ctx, { at: [300, 700], zoom: 3, rot: 12 }, () => {
      at = [m[0] * 300 + m[2] * 700 + m[4], m[1] * 300 + m[3] * 700 + m[5]];
    });
    expect(at[0]).toBeCloseTo(960, 6);
    expect(at[1]).toBeCloseTo(540, 6);
    expect(calls).toEqual(["save", "restore"]);
  });
});
