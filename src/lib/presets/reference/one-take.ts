// "Small things, done well, add up." The reference for the default form: one continuous take.
// A sentence is written by a travelling dot (the camera rides with it), then one pull back shows the
// whole frame and the dot lands as the full stop. Shown to the animator as the scene to build like.
export const film = {
  id: "ref-one-take",
  title: "Small things",
  aspect: "16:9" as const,
  duration: 10,
  prompt: "Write the sentence 'Small things, done well, add up.' with a travelling dot, close up, then pull back to the whole frame.",
  code: String.raw`
const { ease, seg, clamp, lerp, u } = lib;
const P = lib.controls({
  'Line 1': 'Small things,',
  'Line 2': 'done well,',
  'Line 3': 'add up',
  Ground: '#FAF9F5',
  Ink: '#141413',
  Accent: '#D97757',
  'Close-up': [1.8, 1.2, 4],
  Lean: [1, 0, 2],
  Drift: [1, 0, 2],
});
lib.bg(ctx, W, H, P.Ground);

// ── The world: the finished frame, laid out once. The wide shot at the end is exactly this. ──
const M = Math.min(W, H) * 0.1;
const LINES = [P['Line 1'], P['Line 2'], P['Line 3']];
const type = (size) => ({ size, family: 'serif', color: P.Ink });
const wide0 = (s, size) => lib.text(ctx, s, 0, 0, { ...type(size), alpha: 0 }).width;
const size = 190 * u * Math.min(1, (W - 2 * M) / Math.max(...LINES.map((s) => wide0(s, 190 * u))));
const lead = size * 1.16, gap = size * 0.26;
const blockW = Math.max(...LINES.map((s) => wide0(s, size)));
const x0 = (W - blockW) / 2, y0 = H / 2 - (lead * (LINES.length - 1)) / 2 + size * 0.3;
const words = [];
LINES.forEach((line, li) => {
  let x = x0;
  for (const w of line.split(' ')) {
    const wd = wide0(w, size);
    words.push({ w, x, y: y0 + li * lead, end: x + wd, li });
    x += wd + gap;
  }
});
const n = words.length, last = words[n - 1];
const stop = [last.end + size * 0.09, last.y - size * 0.06];   // where the dot ends up: the full stop

// ── One clock for the whole take: the pen writes word 0..n, then rests. ──
// glide keeps its speed through the middle keys, so the travel never stops and starts.
const pen = (q) => lib.glide(q, [[0, 0.35], [0.3, n * 0.42], [0.62, n], [1, n]]);
// The pen's place in the world: along each word, and back across the frame at a line break.
const penAt = (v) => {
  const i = Math.min(n - 1, Math.floor(v)), f = clamp(v - i), w = words[i], prev = words[i - 1];
  const from = prev ? [prev.end, prev.y] : [w.x - size * 0.3, w.y];
  if (i === n - 1) return [lerp(from[0], stop[0], ease.inOut(f)), lerp(from[1], stop[1], ease.inOut(f))];
  return [lerp(from[0], w.end, ease.inOut(f)), lerp(from[1], w.y, ease.inOut(f))];
};
const v = pen(p), at = penAt(v);

// ── The camera: close on the pen, a touch behind it, then one pull back to the whole frame. ──
const wideK = seg(p, 0.6, 0.82, ease.inOut);
const follow = penAt(pen(p - 0.012));
const speed = (penAt(pen(p + 0.004))[0] - penAt(pen(p - 0.004))[0]) / (0.008 * W);
const zoom = lerp(P['Close-up'], 1, wideK) * (1 + 0.03 * P.Drift * seg(p, 0.8, 1));
const look = [lerp(follow[0], W / 2, wideK), lerp(follow[1] - size * 0.28, H / 2, wideK)];
const lean = clamp(speed * -0.5, -5, 5) * P.Lean * (1 - wideK);

lib.camera(ctx, { at: look, zoom, rot: lean }, () => {
  LINES.forEach((_, li) => {
    lib.layer(ctx, 'Line ' + (li + 1), () => {
      words.forEach((w, i) => {
        if (w.li !== li) return;
        const k = seg(v, i - 0.15, i + 0.75, ease.out);          // each word arrives as the pen crosses it
        if (k > 0) lib.text(ctx, w.w, w.x, w.y + (1 - k) * size * 0.22, { ...type(size), alpha: k });
      });
    });
  });
  lib.layer(ctx, 'Dot', () => {
    const land = seg(p, 0.6, 0.68, ease.out);                   // the pen becomes the full stop
    lib.circle(ctx, at[0], at[1], size * lerp(0.045, 0.058, land), { fill: P.Accent });
  });
});
`,
};
