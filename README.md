# animate

Describe a film, drop in your files, get a film. A brief (plus images, a video, a song, a deck, a
font…) becomes a short motion-graphics film drawn with Canvas 2D, which you can then edit on a
timeline and export as MP4.

Live: https://animate.inchipala.com

## How it works

1. **Director** (`/api/generate`, stage `direct`) writes a short plan. The brief decides: the
   plan does what it says and fills only the gaps. The default form is one continuous take (one
   world, one camera, no cuts); a film is cut like an edit (hype) only when the brief asks for
   that by name or a hype style is picked.
2. **Animator** (stage `animate`) writes the film as one function,
   `scene(ctx, W, H, t, T, p, lib, assets)`: a pure function of time, drawn with the kit in
   `src/lib/kit.ts` and the effects in `src/lib/fx.ts`. It sees the instructions and the
   reference scene for its kind of film only (`animatorPrompt` in `src/lib/prompt.ts`).
3. **Review** (`/api/critique`) holds stills of the film against the brief and the image it came
   with. Only real defects are fixed, once, as edits to the scene (`src/lib/patch.ts`); the film
   is looked at again and a fix that made it worse is dropped.
4. **Sound** (`/api/audio-plan`, `/api/audio`) plans and generates effects, voice and music, or
   uses the track you attached.

A dropped video with no brief is recreated shot for shot (`/api/elements`, `/api/separate`).
Every stage can be continued where it stopped (`src/lib/resume.ts`).

In the editor (`/editor/[id]`, `src/editor/`), each object the film's code draws with `lib.layer`
is a layer you can move, resize, fade, hide and trim (a deleted one can be brought back from its
code layer); text is split into text layers; the controls the film declares with `lib.controls`
become its own panel; and the timeline shows the beat of the film's music and snaps to it.

Signed-in films live in a private Blob store under `users/<id>/` (`src/lib/store.ts`): the film
records, and each film's images, sound, fonts and exported videos. The library is read through an
index, so only films that changed are fetched (`cloudLibrary` in `src/lib/library.ts`).

## Where things are

| Path | What |
| --- | --- |
| `src/components/Studio.tsx` | The Studio: composer, build pipeline, library, sound, export |
| `src/lib/prompt.ts` | The director's and animator's instructions |
| `src/lib/kit.ts`, `fx.ts`, `controls.ts` | What a film's code can draw with |
| `src/lib/presets/showcase/` | The example films (also the animator's reference scenes) |
| `src/lib/intake.ts` | Reading any dropped file (see `docs/file-intake.md`) |
| `src/lib/limits.ts` | Rate limits for every route that spends money or storage |
| `src/editor/` | The timeline editor: document, renderer, text split, element layers, agent tools |
| `src/app/api/` | Server routes |
| `public/previews/` | Looping clips for the example tiles (re-render one when its example changes) |

## Running it

```bash
npm install
cp .env.local.example .env.local   # then add ANTHROPIC_API_KEY
npm run dev
```

Only `ANTHROPIC_API_KEY` is required. `.env.local.example` lists every setting and what it turns on.

```bash
npm test        # vitest
npm run lint    # eslint
npx tsc --noEmit -p .
npm run build
```

## Deploying

The project deploys to Vercel with the CLI (`vercel deploy --prod`); there is no Git remote.
Environment variables are set in the Vercel project. On the free plan a request may run for 300
seconds, which is why long stages hand back partial work and continue.

## Notes for agents

Read `AGENTS.md` first: this Next.js version differs from older ones, and its docs ship in
`node_modules/next/dist/docs/`.
