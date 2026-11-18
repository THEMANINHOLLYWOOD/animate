// A change to a scene written as edits (find this passage, put that in its place) instead of the whole
// scene again: a fix or a small revision comes back in seconds, and nothing it didn't touch can drift.

export type Edit = { find: string; replace: string };

// The edits in a reply, in order: <edit><find>…</find><replace>…</replace></edit>. The newline after
// an opening tag and before a closing one belongs to the tag, not the passage.
export function readEdits(text: string): Edit[] {
  const inner = (s: string) => s.replace(/^[ \t]*\r?\n/, "").replace(/\r?\n[ \t]*$/, "");
  return [...text.matchAll(/<edit>\s*<find>([\s\S]*?)<\/find>\s*<replace>([\s\S]*?)<\/replace>\s*<\/edit>/g)].map((m) => ({ find: inner(m[1]), replace: inner(m[2]) }));
}

const squash = (line: string) => line.trim().replace(/\s+/g, " ");

// Where `find` sits in `code`, as [start, end) character offsets: every place it appears exactly,
// else every run of whole lines that reads the same once indentation and spacing are set aside.
function places(code: string, find: string): [number, number][] {
  const exact: [number, number][] = [];
  for (let i = code.indexOf(find); i >= 0; i = code.indexOf(find, i + 1)) exact.push([i, i + find.length]);
  if (exact.length) return exact;
  const want = find.split("\n").map(squash);
  while (want.length && !want[0]) want.shift();
  while (want.length && !want[want.length - 1]) want.pop();
  if (!want.length) return [];
  const lines = code.split("\n");
  const starts: number[] = [];
  let at = 0;
  for (const l of lines) {
    starts.push(at);
    at += l.length + 1;
  }
  const got = lines.map(squash);
  const out: [number, number][] = [];
  for (let i = 0; i + want.length <= lines.length; i++)
    if (want.every((w, j) => got[i + j] === w)) out.push([starts[i], starts[i + want.length - 1] + lines[i + want.length - 1].length]);
  return out;
}

// The scene with every edit applied whose passage is found exactly once; the rest are reported
// (not found, or found more than once) and change nothing.
export function applyEdits(code: string, edits: Edit[]): { code: string; applied: number; missed: { find: string; why: "not found" | "found more than once" }[] } {
  const missed: { find: string; why: "not found" | "found more than once" }[] = [];
  let applied = 0;
  for (const e of edits) {
    const at = places(code, e.find);
    if (at.length !== 1) {
      missed.push({ find: e.find, why: at.length ? "found more than once" : "not found" });
      continue;
    }
    let [a, b] = at[0];
    // Deleting whole lines takes their line break too.
    if (!e.replace && (a === 0 || code[a - 1] === "\n") && code[b] === "\n") b++;
    else if (!e.replace && a > 0 && code[a - 1] === "\n" && b === code.length) a--;
    code = code.slice(0, a) + e.replace + code.slice(b);
    applied++;
  }
  return { code, applied, missed };
}

// The largest js code block in a reply: a whole scene, when the reply is one.
export const sceneIn = (text: string) => [...text.matchAll(/```(?:js|javascript)?\s*\n([\s\S]*?)```/g)].map((m) => m[1]).sort((a, b) => b.length - a.length)[0] as string | undefined;

// What a reply to "change this scene" makes of it: its edits applied (every one of them, or the reply
// doesn't count), else the whole scene it sent. No code means the change has to be asked for again, whole.
export function changedScene(text: string, current: string): { code?: string; edits: number; missed: number } {
  const edits = readEdits(text);
  if (!edits.length) return { code: sceneIn(text), edits: 0, missed: 0 };
  const r = applyEdits(current, edits);
  return { code: r.missed.length ? undefined : r.code, edits: edits.length, missed: r.missed.length };
}
