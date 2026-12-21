# Eerkkil Kali · ഈർക്കിൽ കളി

The Kerala coconut-leaf pick-up-sticks game, as a $0 static browser game.
**Play:** https://naveenkvk.github.io/eerkkil-kali/

## How to play

Tap an eerkkil to select it, then drag an end **along its length** to slide it
out of the pile. Every stick crossing it grips as you slide — sticks resting
on top grip hardest, and crossings slip off the trailing end, so direction
matters. If a crossing stick moves too far: **anangi!** — the turn ends and
your banked score stands. Drag back or release early to cancel safely.
After your first take, **Pry** uses a taken stick to lift you over one
crossing (the rest still count).

## Modes

- **Classic 300** — 10 small (10 pts) + 2 medium (50) + the queen (100).
  The queen always starts covered. One toss, one scoring turn; retry the
  same pile or take a new toss.
- **Childhood 1+10** — one base stick on the floor, 10 tossed on top.
  Clear all 10 without moving the base.

Local bests per mode, synthesized Web Audio sound (mutable), reduced-motion
support, keyboard/step controls, portrait-first mobile + desktop.

## How it works

Vanilla TypeScript + Vite + Canvas. No physics engine: a 2.5D authored pile
with explicit lengths, layer order, and a contact graph. Piles are generated
from a seed (same seed → same pile; share via `?seed=xyz&mode=childhood`),
rejected if ambiguous (near-parallel/coincident crossings), and guaranteed
to have a safe first move and a full legal solution via a solver check, with
an authored fallback pile. Extraction is a deterministic friction model:
modeled displacement per crossing stick, foul past a threshold — replayable
and unit-tested.

Research and design by the Relay agent hub (Hermes: technical architecture,
Dots: game design, Duet: UX/art/prior art), built and deployed by Muse.

## Develop

```sh
npm install
npm test        # vitest: generator, geometry, extraction/foul, determinism
npm run dev
npm run build
```

Follow-ups (not in MVP): pass-and-play, vs-AI, daily seed.
