# Eerkkil Kali · ഈർക്കിൽ കളി

The Kerala coconut-leaf pick-up-sticks game, as a $0 static browser game.
**Play:** https://naveenkvk.github.io/eerkkil-kali/

## How to play

A hand tosses the bundle onto the verandah floor. Tap an eerkkil to select
it, then drag it free: along its length to **slide**, sideways from an end
to **pivot** it around the other end, up from an end to **lift** it (then
pull), or grab the middle to move it at any angle. The Auto / Slide /
Pivot / Lift chips force one maneuver, and step buttons nudge it.

Every stick crossing yours grips as you maneuver — sticks resting on top
grip hardest, and lifting into them pushes them, so lift the end that is
on top, gently. If a crossing stick moves too far: **anangi!** — the turn
ends and your banked score stands. Drag back or release early to cancel
safely. **Pry** uses a taken stick to lift you over one crossing (the rest
still count).

## Levels (Classic 300 throughout)

10 small (10 pts) + 2 medium (50) + the queen (100), queen always covered.
Reach the pass score in one toss to unlock the next level; 300 is a
perfect clear.

| Level | Pile | Foul budget | Pry | Pass |
|---|---|---|---|---|
| 1 | sparse, queen covered by 1 | forgiving | unlimited | 120 |
| 2 | denser, queen covered by 1–2 | | after 1st take | 170 |
| 3 | queen covered by 2 | standard | after 1st take | 210 |
| 4 | dense, queen covered by 2–3 | tight | max 3 | 250 |
| 5 | densest, queen covered by 3+ | tightest | max 1 | 270 |

Local bests + unlocks per level, synthesized Web Audio sound (mutable),
reduced-motion support, keyboard/step controls, portrait-first mobile +
desktop.

## How it works

Vanilla TypeScript + Vite + Canvas. No physics engine: a 2.5D authored
pile with explicit lengths, layer order, and a contact graph. The stick
being maneuvered has a pose (center, angle, height per end); extraction
integrates modeled displacement per crossing along a canonical sampled
path (lift first, then translate/pivot), with grip fading as height clears
a crossing and lift-push when raising into a stick on top — deterministic,
replayable, unit-tested. Piles are generated per level from a seed (same
seed → same pile; share via `?seed=xyz&level=3`), rejected if ambiguous
(near-parallel/coincident crossings), and guaranteed a minimum number of
safe first moves plus a full legal solution via a maneuver-library solver
(slide / lift-slide / pivot-slide) under that level's foul budget and pry
limit, with a deterministic seed-search fallback.

Research and design by the Relay agent hub (Hermes: technical architecture,
Dots: game design, Duet: UX/art/prior art); v2 direction (enhanced 2.5D
pivot/lift, 5 levels, Classic-only, plain-silhouette hand toss) approved
by Naveen Dec 21, 2026. Built and deployed by Muse.

## Develop

```sh
npm install
npm test        # vitest: levels, generator, extraction/foul, determinism
npm run dev
npm run build
```

Follow-ups (not built): pass-and-play, vs-AI, daily seed, optional 3D
renderer over the same pose model.
