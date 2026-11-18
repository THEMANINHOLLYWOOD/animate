import type Anthropic from "@anthropic-ai/sdk";
import { anthropicClient, MODEL, modelError, replyJson } from "@/lib/anthropic";
import { clip, errorResponse, limit, within } from "@/lib/limits";

export const maxDuration = 120;

// The film is checked against its own frames: a contact sheet and a phone-width strip, read
// against the brief (and the image it came with), with only real defects sent back to be fixed.

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["scores", "problems", "verdict"],
  properties: {
    scores: {
      type: "object",
      additionalProperties: false,
      required: ["brief", "readability", "motion", "composition", "restraint"],
      properties: {
        brief: { type: "integer", description: "1-10: does the film do what the brief asked, the way it asked, and match the attached subject (values, words, layout, colours)?" },
        readability: { type: "integer", description: "1-10: every line readable at phone width, nothing overlapping or clipped" },
        motion: { type: "integer", description: "1-10: continuous, eased and purposeful; no pops, jumps or frozen stretches (HYPE: force and rhythm of the edit)" },
        composition: { type: "integer", description: "1-10: hierarchy, spacing, safe margins, a clear focal point in every frame" },
        restraint: { type: "integer", description: "1-10: nothing on screen the brief didn't need: no added effects, cuts, colours, copy or decoration (HYPE: how finished and how different each shot is)" },
      },
    },
    problems: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["t", "kind", "issue", "fix"],
        properties: {
          t: { type: "number", description: "Film time in seconds where it shows" },
          kind: { type: "string", enum: ["defect", "polish"], description: "defect: something is wrong (see the list). polish: a matter of taste that could be nicer" },
          issue: { type: "string", description: "What is wrong, concretely (what overlaps what, what is too small, what pops)" },
          fix: { type: "string", description: "The smallest change to the scene that fixes it" },
        },
      },
    },
    verdict: { type: "string", description: "One sentence for the user" },
  },
};

const SYSTEM = `You review stills of a short film rendered from code, as the director who has to sign it off. You are given the brief the user wrote, any image they attached as the film's subject, the plan the film was built from, a contact sheet (frames in order, each labelled with its time) and a strip of the same frames at phone width.

The standard is the brief: a film is good when it does what was asked, cleanly. More happening is not better. A calm, minimal film that does exactly what the brief describes scores high; a busy one that adds things nobody asked for scores low on restraint.

Score 1-10 on: brief (it does what was asked, and matches the attached subject: its values, words, layout and colours) · readability at phone size · motion (continuous and eased, no pops or jumps between adjacent frames) · composition · restraint (nothing added that the brief did not need).

Then list the problems, worst first, three at most, each marked as a defect or as polish.
A defect is one of: text overlapping other text or shapes; text clipped by the frame edge or cut off; type too small to read at phone width; an empty, broken or blurry frame; an element that jumps between neighbouring frames instead of moving; copy or data that differs from the brief or the attachment; something the brief asked for that is missing; something the brief did not ask for that fights it (hard cuts, flashes, shake, glitch, colour split, an invented accent colour, extra copy or decoration, in a film that was not asked to be an edit); the last frame not holding the finished picture; a loop whose last frame does not meet its first.
When the film rebuilds an attached image, small labels that are just as small in the attachment are not a defect at the wide framing, as long as the camera was close enough to read the important ones earlier.
Everything else is polish. Polish is never a reason to change the film, so mention it only if it is worth the user's attention. A held frame, empty space, few elements and slow motion are not problems.

When the plan's Register is HYPE, judge it as an edit cut to music instead. There, hard cuts, type cropped by the frame edges, flashes, shake, colour split, glitches and grain are the intended language: never report them, and never ask for crossfades, gentler motion or smaller type. Its defects are what kills an edit: a frame that could be a slide in a deck, two neighbouring shots with the same composition and colours, a shot that sits finished and static before its cut, type that is small or timid, the name not landing hard at the drop, an end card that cannot be read.

Be concrete: which element, where, at what time, and the smallest change that fixes it (move, resize, retime or remove; not "add"). If the film is good, say so and return no problems. Never invent problems to fill the list.`;

export async function POST(req: Request) {
  const limited = await limit(req, "critique");
  if (limited) return limited;
  const b = (await req.json().catch(() => null)) ?? {};
  // The Studio sends two sheets (a contact sheet and a phone strip).
  const images = (Array.isArray(b.images) ? b.images : []) as { name: string; data: string }[];
  if (!images.length || images.length > 4 || images.some((img) => typeof img?.data !== "string")) return errorResponse("Send one to four frame sheets.", 400);
  const content: Anthropic.ContentBlockParam[] = [];
  for (const img of images) {
    content.push({ type: "text", text: `${clip(img.name, 100)}:` });
    content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: img.data } });
  }
  // The image the brief came with (the film's subject), so the frames can be held against it.
  const refs = (Array.isArray(b.refs) ? b.refs : []) as { name: string; mediaType: string; data: string }[];
  for (const r of refs.slice(0, 2)) {
    if (typeof r?.data !== "string" || !["image/png", "image/jpeg", "image/gif", "image/webp"].includes(r.mediaType)) continue;
    content.push({ type: "text", text: `Attached with the brief, "${clip(r.name, 100)}":` });
    content.push({ type: "image", source: { type: "base64", media_type: r.mediaType as "image/png", data: r.data } });
  }
  const duration = Math.min(120, Math.max(1, Number(b.duration) || 10));
  content.push({
    type: "text",
    text: [`Film: ${duration}s, ${clip(b.aspect, 12)}.`, b.brief ? `The brief:\n${clip(b.brief, 8000)}` : "", b.treatment ? `The plan:\n${clip(b.treatment, 20_000)}` : "", "Review the frames."].filter(Boolean).join("\n\n"),
  });
  try {
    // Thinking counts against max_tokens, so the cap leaves room for it.
    const r = await anthropicClient().messages.create(
      {
        model: MODEL,
        max_tokens: 16000,
        output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
        system: SYSTEM,
        messages: [{ role: "user", content }],
      },
      { signal: within(req, 110_000) },
    );
    const out = replyJson<{ scores: Record<string, number>; problems: unknown[] }>(r);
    console.log(`[critique] ${JSON.stringify(out.scores)} problems=${out.problems.length}`);
    return Response.json(out);
  } catch (e) {
    return Response.json({ error: modelError(e) }, { status: 502 });
  }
}
