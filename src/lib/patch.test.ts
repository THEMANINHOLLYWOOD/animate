import { describe, expect, it } from "vitest";
import { applyEdits, changedScene, readEdits } from "./patch";

const SCENE = ["const A = 1;", "lib.bg(ctx, W, H, '#000');", "  lib.text(ctx, 'Hello', 10, 20, { size: 40 * u });", "  lib.text(ctx, 'World', 10, 80, { size: 40 * u });", "// end"].join("\n");
const edit = (find: string, replace: string) => `<edit>\n<find>\n${find}\n</find>\n<replace>\n${replace}\n</replace>\n</edit>`;

describe("readEdits", () => {
  it("reads each edit in order, with the lines around the tags dropped", () => {
    const e = readEdits(`<note>Bigger.</note>\n${edit("const A = 1;", "const A = 2;")}\n${edit("// end", "// done")}`);
    expect(e).toEqual([{ find: "const A = 1;", replace: "const A = 2;" }, { find: "// end", replace: "// done" }]);
  });
  it("keeps the indentation of the first line and blank replacements", () => {
    const e = readEdits("<edit><find>\n  lib.text(ctx, 'Hello', 10, 20, { size: 40 * u });\n</find><replace>\n</replace></edit>");
    expect(e).toEqual([{ find: "  lib.text(ctx, 'Hello', 10, 20, { size: 40 * u });", replace: "" }]);
  });
  it("finds nothing in a reply that is a whole scene", () => {
    expect(readEdits("<title>x</title>\n```js\nconst a = 1;\n```")).toEqual([]);
  });
});

describe("applyEdits", () => {
  it("replaces each passage once", () => {
    const r = applyEdits(SCENE, [{ find: "size: 40 * u });\n  lib.text(ctx, 'World'", replace: "size: 64 * u });\n  lib.text(ctx, 'World'" }, { find: "const A = 1;", replace: "const A = 3;" }]);
    expect(r.code).toContain("const A = 3;");
    expect(r.code).toContain("'Hello', 10, 20, { size: 64 * u }");
    expect(r.code).toContain("'World', 10, 80, { size: 40 * u }");
    expect(r.missed).toEqual([]);
  });
  it("matches a passage whose indentation or line ends differ", () => {
    const r = applyEdits(SCENE, [{ find: "lib.text(ctx, 'World', 10, 80, { size: 40 * u });  ", replace: "  lib.text(ctx, 'World', 10, 90, { size: 40 * u });" }]);
    expect(r.missed).toEqual([]);
    expect(r.code).toContain("'World', 10, 90");
    expect(r.code.split("\n")).toHaveLength(5);
  });
  it("reports a passage that isn't there, and one that is there twice, and changes nothing for them", () => {
    const r = applyEdits(SCENE, [{ find: "const B = 1;", replace: "x" }, { find: "{ size: 40 * u });", replace: "y" }, { find: "// end", replace: "// fin" }]);
    expect(r.missed).toHaveLength(2);
    expect(r.code).toBe(SCENE.replace("// end", "// fin"));
  });
  it("deletes a passage with its line", () => {
    const r = applyEdits(SCENE, [{ find: "  lib.text(ctx, 'World', 10, 80, { size: 40 * u });", replace: "" }]);
    expect(r.code.split("\n")).toEqual(["const A = 1;", "lib.bg(ctx, W, H, '#000');", "  lib.text(ctx, 'Hello', 10, 20, { size: 40 * u });", "// end"]);
  });
  it("puts dollar signs in a replacement as they are", () => {
    const r = applyEdits(SCENE, [{ find: "'Hello'", replace: "'$& $1 $$'" }]);
    expect(r.code).toContain("'$& $1 $$'");
  });
});

describe("changedScene", () => {
  it("applies a reply made of edits", () => {
    const r = changedScene(`<note>Renamed.</note>\n${edit("// end", "// fin")}`, SCENE);
    expect(r).toEqual({ code: SCENE.replace("// end", "// fin"), edits: 1, missed: 0 });
  });
  it("takes a whole scene when the reply is one", () => {
    expect(changedScene("<title>t</title>\n```js\nconst a = 1;\n```", SCENE).code).toBe("const a = 1;\n");
  });
  it("gives no code when any edit doesn't fit, so nothing is half applied", () => {
    const r = changedScene(`${edit("// end", "// fin")}\n${edit("nowhere", "x")}`, SCENE);
    expect(r.code).toBeUndefined();
    expect(r.missed).toBe(1);
  });
  it("gives no code for a reply with neither", () => {
    expect(changedScene("Sorry.", SCENE).code).toBeUndefined();
  });
});
