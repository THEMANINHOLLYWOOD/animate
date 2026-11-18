import { describe, expect, it } from "vitest";
import { animatorPrompt, DIRECTOR_PROMPT, isHype } from "./prompt";
import { STYLES } from "./styles";

describe("isHype: when a film is built as an edit", () => {
  it("is when the plan's register says so", () => {
    expect(isHype({ treatment: "**Register** — HYPE, 128 BPM, driving\n\n**Title** — X" })).toBe(true);
  });
  it("is not for a plan in any other register, even one that mentions the word later", () => {
    expect(isHype({ treatment: "**Register** — ONE TAKE, driving\n\n**Film** — No HYPE here, no cuts." })).toBe(false);
    expect(isHype({ treatment: "**Register** — EXPLAINER, steady" })).toBe(false);
    expect(isHype({})).toBe(false);
  });
  it("is when the picked style says so, and not for a style that is only a look", () => {
    const of = (id: string) => STYLES.find((s) => s.id === id)!.guidance;
    expect(isHype({ style: of("hype-edit") })).toBe(true);
    expect(isHype({ style: of("trailer") })).toBe(true);
    expect(isHype({ style: of("ink") })).toBe(false);
    expect(isHype({ style: of("editorial") })).toBe(false);
  });
  it("is for a scene being changed that runs on the beat clock", () => {
    expect(isHype({ code: "const B = lib.beats(p, 32); const C = lib.shot(B.x, CUTS);" })).toBe(true);
    expect(isHype({ code: "const L = lib;\nconst B = L.beats(p, 30);" })).toBe(true);
    expect(isHype({ code: "lib.camera(ctx, { at: [0, 0], zoom: 2 }, () => {});" })).toBe(false);
  });
});

describe("animatorPrompt: each kind of film sees its own instructions only", () => {
  const take = animatorPrompt(), hype = animatorPrompt({ hype: true }), explainer = animatorPrompt({ explainer: true });
  it("builds a film as one continuous take unless it is an edit", () => {
    expect(take).toContain("# One continuous take");
    expect(take).toContain("lib.glide");
    expect(take).not.toContain("# This film is HYPE");
    // Neither the edit's reference scene nor its clock is shown to a film that isn't one.
    expect(take).not.toContain("L.beats(p, 30)");
    expect(take).not.toContain("NOISE LAB");
    expect(hype).toContain("L.beats(p, 30)");
    expect(hype).toContain("NOISE LAB");
  });
  it("gives an edit the playbook and the edit's reference, and not the take's", () => {
    expect(hype).toContain("# This film is HYPE");
    expect(hype).not.toContain("# One continuous take");
    expect(hype).not.toContain("Small things,");
  });
  it("adds the explainer's reference only for a film that teaches", () => {
    expect(explainer).toContain("# Reference scene for EXPLAINER films");
    expect(take).not.toContain("# Reference scene for EXPLAINER films");
    expect(animatorPrompt({ hype: true, explainer: true })).not.toContain("# Reference scene for EXPLAINER films");
  });
  it("puts the brief first, and asks for changes as edits", () => {
    for (const p of [take, hype, explainer]) {
      expect(p).toContain("# The brief decides");
      expect(p).toContain("<edit>");
      expect(p.indexOf("# The brief decides")).toBeLessThan(p.indexOf("# Hard rules"));
    }
  });
  it("no longer tells any film to keep adding things", () => {
    for (const p of [take, explainer, DIRECTOR_PROMPT]) expect(p).not.toMatch(/Something new (must happen|happens) (on screen )?every/);
  });
});

describe("the director", () => {
  it("defaults to one continuous take and makes an edit something that is asked for", () => {
    expect(DIRECTOR_PROMPT).toContain("ONE TAKE (the default)");
    expect(DIRECTOR_PROMPT).toContain("Energy words alone never make a film HYPE");
    expect(DIRECTOR_PROMPT).not.toContain("When in doubt between HYPE and anything else");
  });
});
