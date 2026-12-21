import { allCrossings, crossingsFor, endpoints, segmentCrossing } from './geometry';
import { solverWitnessDetailed } from './extraction';
import { levelDef, type LevelDef } from './levels';
import { rngFromSeed } from './rng';
import { LENGTHS, POINTS, type Pile, type Stick, type StickKind } from './types';

const MAX_ATTEMPTS = 400;
const MIN_SIN = Math.sin((8 * Math.PI) / 180); // reject near-parallel crossings

function makeStick(
  id: number,
  kind: StickKind,
  cx: number,
  cy: number,
  angle: number,
  z: number,
): Stick {
  return { id, kind, length: LENGTHS[kind], points: POINTS[kind], cx, cy, angle, z, taken: false };
}

function onBoard(sticks: Stick[]): boolean {
  return sticks.every((s) =>
    endpoints(s).every((p) => p.x >= 1.5 && p.x <= 98.5 && p.y >= 1.5 && p.y <= 98.5),
  );
}

function stickOnBoard(s: Stick): boolean {
  return endpoints(s).every((p) => p.x >= 1.5 && p.x <= 98.5 && p.y >= 1.5 && p.y <= 98.5);
}

/** Reject ambiguous piles: near-parallel crossings or coincident junctions. */
function unambiguous(sticks: Stick[]): boolean {
  const crossings = allCrossings(sticks);
  if (crossings.some((c) => c.sinAngle < MIN_SIN)) return false;
  for (const s of sticks) {
    const positions = crossingsFor(s, sticks)
      .map((c) => c.s)
      .sort((a, b) => a - b);
    for (let i = 1; i < positions.length; i++) {
      if (positions[i] - positions[i - 1] < 1.6) return false;
    }
  }
  return true;
}

function solverOpts(def: LevelDef) {
  return {
    foulBudget: def.foulBudget,
    pryMaxUses: def.pryMaxUses,
    pryNeedsFirstTake: def.pryNeedsFirstTake,
  };
}

export function queenCoverCount(sticks: Stick[]): number {
  const queen = sticks.find((s) => s.kind === 'queen');
  if (!queen) return 0;
  return crossingsFor(queen, sticks).filter((c) => c.otherAbove).length;
}

/** Full level validation: density, queen cover, safe first moves, solvable. */
export function validForLevel(sticks: Stick[], def: LevelDef): boolean {
  if (!onBoard(sticks) || !unambiguous(sticks)) return false;
  const total = allCrossings(sticks).length;
  if (total < def.crossings[0] || total > def.crossings[1]) return false;
  const cover = queenCoverCount(sticks);
  if (cover < def.queenCover[0] || cover > def.queenCover[1]) return false;
  const witness = solverWitnessDetailed(sticks, solverOpts(def));
  return witness !== null && witness.safeFirstCount >= def.minSafeFirst;
}

/**
 * Constructive candidate: queen first (lowest), guaranteed cover sticks
 * crossing her, then the rest placed one by one, each placement scored
 * toward the level's crossing-density and queen-cover targets. This hits
 * narrow per-level ranges (e.g. L1 queen covered by exactly 1) that pure
 * random scatter almost never produces.
 */
function candidate(rng: () => number, def: LevelDef): Stick[] | null {
  const sticks: Stick[] = [];
  const queenAngle = rng() * Math.PI;
  const qx = 50 + (rng() - 0.5) * 8;
  const qy = 50 + (rng() - 0.5) * 8;
  sticks.push(makeStick(0, 'queen', qx, qy, queenAngle, 0));

  const coverTarget =
    def.queenCover[0] +
    Math.floor(rng() * (Math.min(def.queenCover[1], def.queenCover[0] + 3) - def.queenCover[0] + 1));
  const targetTotal =
    def.crossings[0] + Math.floor(rng() * (def.crossings[1] - def.crossings[0] + 1));

  // Guaranteed cover: small sticks crossing the queen's interior, above her.
  const guaranteed = def.queenCover[0];
  const slots = [-20, 0, 20, -10, 10].slice(0, guaranteed);
  let nextId = 1;
  for (const slot of slots) {
    const along = slot + (rng() - 0.5) * 6;
    const angle =
      queenAngle + ((40 + rng() * 70) * Math.PI) / 180 * (rng() < 0.5 ? 1 : -1);
    const cover = makeStick(
      nextId++,
      'small',
      qx + Math.cos(queenAngle) * along + (rng() - 0.5) * 4,
      qy + Math.sin(queenAngle) * along + (rng() - 0.5) * 4,
      angle,
      0, // z assigned below
    );
    if (!stickOnBoard(cover)) return null;
    sticks.push(cover);
  }

  const kinds: StickKind[] = [
    'medium',
    'medium',
    ...Array.from({ length: 10 - guaranteed }, () => 'small' as StickKind),
  ];
  // Shuffle placement order so mediums are not always placed first.
  for (let i = kinds.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [kinds[i], kinds[j]] = [kinds[j], kinds[i]];
  }

  let total = allCrossings(sticks).length;
  // z-order is assigned after placement, so count the guaranteed covers
  // directly instead of via queenCoverCount (which needs z).
  let cover = guaranteed;
  for (let ki = 0; ki < kinds.length; ki++) {
    const kind = kinds[ki];
    const remaining = kinds.length - ki;
    let best: { stick: Stick; newCrossings: number; queenCross: number } | null = null;
    let bestScore = Infinity;
    for (let t = 0; t < 90; t++) {
      const r = def.spread * Math.sqrt(rng());
      const theta = rng() * Math.PI * 2;
      const s = makeStick(
        nextId,
        kind,
        50 + Math.cos(theta) * r,
        50 + Math.sin(theta) * r * 0.92,
        rng() * Math.PI,
        0,
      );
      if (!stickOnBoard(s)) continue;
      let newCrossings = 0;
      let queenCross = 0;
      let bad = false;
      const positionsOnNew: number[] = [];
      let junctionClashes = 0;
      for (const other of sticks) {
        const c = segmentCrossing(s, other);
        if (c) {
          if (c.sinAngle < MIN_SIN) {
            bad = true;
            break;
          }
          newCrossings++;
          if (other.kind === 'queen') queenCross++;
          // Coincident junctions (crossings < 1.6 apart along a stick)
          // read ambiguously; steer placement away from creating them,
          // on both the new stick and the stick being crossed.
          if (positionsOnNew.some((p) => Math.abs(p - c.sA) < 1.6)) junctionClashes++;
          positionsOnNew.push(c.sA);
          if (crossingsFor(other, sticks).some((oc) => Math.abs(oc.s - c.sB) < 1.6)) {
            junctionClashes++;
          }
        }
      }
      if (bad) continue;
      if (cover + queenCross > def.queenCover[1]) continue;
      const desired = Math.max(0, (targetTotal - total) / remaining);
      let score = Math.abs(newCrossings - desired) + rng() * 0.7 + junctionClashes * 2.5;
      if (total + newCrossings > def.crossings[1]) score += 5;
      // Steer queen cover toward this candidate's target.
      if (queenCross > 0 && cover >= coverTarget) score += 1.2;
      if (queenCross > 0 && cover < coverTarget) score -= 0.8;
      if (score < bestScore) {
        bestScore = score;
        best = { stick: s, newCrossings, queenCross };
      }
    }
    if (!best) return null;
    sticks.push(best.stick);
    nextId++;
    total += best.newCrossings;
    cover += best.queenCross;
  }

  // Layer order: queen at the bottom, guaranteed covers on top, the rest
  // shuffled in between. Total z order keeps layering acyclic.
  const coverIds = new Set(sticks.slice(1, 1 + guaranteed).map((s) => s.id));
  const middleZs = Array.from({ length: 12 - guaranteed }, (_, i) => i + 1);
  for (let i = middleZs.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [middleZs[i], middleZs[j]] = [middleZs[j], middleZs[i]];
  }
  let mi = 0;
  for (const s of sticks) {
    if (s.kind === 'queen') s.z = 0;
    else if (coverIds.has(s.id)) s.z = 12 - (guaranteed - 1) + [...coverIds].indexOf(s.id);
    else s.z = middleZs[mi++];
  }
  return sticks;
}

/**
 * Deterministic fallback: seed-search with fixed internal seeds until a
 * valid pile for the level turns up. Only used if sampling exhausts its
 * attempts; the search itself is deterministic, so a seed always yields
 * the same pile.
 */
export function fallbackPile(level: number, seed: string): Pile {
  const def = levelDef(level);
  for (let i = 0; i < 200; i++) {
    const rng = rngFromSeed(`fallback:${level}:${i}`);
    for (let attempt = 0; attempt < 60; attempt++) {
      const sticks = candidate(rng, def);
      if (sticks && validForLevel(sticks, def)) return { level, seed, sticks };
    }
  }
  // Should be unreachable; return the last candidate shape regardless so
  // the game never hard-crashes. Tests assert validity across seeds.
  const rng = rngFromSeed(`fallback:${level}:last`);
  const sticks = candidate(rng, def) ?? [];
  return { level, seed, sticks };
}

export function generatePile(level: number, seed: string): Pile {
  const def = levelDef(level);
  const rng = rngFromSeed(`level${level}:${seed}`);
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const sticks = candidate(rng, def);
    if (sticks && validForLevel(sticks, def)) return { level, seed, sticks };
  }
  return fallbackPile(level, seed);
}
