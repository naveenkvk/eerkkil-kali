import { allCrossings, crossingsFor, endpoints } from './geometry';
import { hasSafeFirstMove, solverWitness } from './extraction';
import { rngFromSeed } from './rng';
import { LENGTHS, POINTS, type Mode, type Pile, type Stick, type StickKind } from './types';

const MAX_ATTEMPTS = 300;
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

function densityOk(sticks: Stick[], minTotal: number, maxTotal: number): boolean {
  const total = allCrossings(sticks).length;
  return total >= minTotal && total <= maxTotal;
}

function classicCandidate(rng: () => number): Stick[] {
  const sticks: Stick[] = [];
  const queenAngle = rng() * Math.PI;
  const qx = 50 + (rng() - 0.5) * 10;
  const qy = 50 + (rng() - 0.5) * 10;
  sticks.push(makeStick(0, 'queen', qx, qy, queenAngle, 0));

  // Guaranteed cover: one small stick crosses the queen's interior, above her.
  const along = (rng() - 0.5) * 36;
  const coverAngle = queenAngle + (35 + rng() * 85) * (Math.PI / 180) * (rng() < 0.5 ? 1 : -1);
  sticks.push(
    makeStick(
      1,
      'small',
      qx + Math.cos(queenAngle) * along,
      qy + Math.sin(queenAngle) * along,
      coverAngle,
      12,
    ),
  );

  const kinds: StickKind[] = [
    'medium',
    'medium',
    ...Array.from({ length: 9 }, () => 'small' as StickKind),
  ];
  const zs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  for (let i = zs.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [zs[i], zs[j]] = [zs[j], zs[i]];
  }
  kinds.forEach((kind, i) => {
    const r = 24 * Math.sqrt(rng());
    const theta = rng() * Math.PI * 2;
    sticks.push(
      makeStick(
        i + 2,
        kind,
        50 + Math.cos(theta) * r,
        50 + Math.sin(theta) * r * 0.92,
        rng() * Math.PI,
        zs[i],
      ),
    );
  });
  return sticks;
}

function childhoodCandidate(rng: () => number): Stick[] {
  const sticks: Stick[] = [];
  const baseAngle = (rng() - 0.5) * 0.35;
  sticks.push(makeStick(0, 'base', 50, 56, baseAngle, 0));
  // Spread toss anchors along the base so crossings stay legible instead of
  // clustering into coincident junctions (which made ~30% of seeds fall back
  // to the identical hand-authored pile). Seven sticks are anchored across
  // the base at a readable angle; three land loose beside it.
  const slots = [-27, -21, -15, -9, -3, 3, 9, 15, 21, 27];
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [slots[i], slots[j]] = [slots[j], slots[i]];
  }
  const loose = new Set<number>();
  while (loose.size < 3) loose.add(Math.floor(rng() * 10));
  for (let i = 0; i < 10; i++) {
    const along = slots[i] + (rng() - 0.5) * 5;
    const isLoose = loose.has(i);
    const off = isLoose ? (10 + rng() * 8) * (rng() < 0.5 ? -1 : 1) : (rng() - 0.5) * 10;
    const angle = isLoose ? rng() * Math.PI : baseAngle + 0.7 + rng() * 1.74;
    const cx = 50 + Math.cos(baseAngle) * along - Math.sin(baseAngle) * off;
    const cy = 56 + Math.sin(baseAngle) * along + Math.cos(baseAngle) * off;
    sticks.push(makeStick(i + 1, 'small', cx, cy, angle, i + 1));
  }
  return sticks;
}

function validClassic(sticks: Stick[]): boolean {
  if (!onBoard(sticks) || !unambiguous(sticks) || !densityOk(sticks, 12, 34)) return false;
  const queen = sticks[0];
  const covered = crossingsFor(queen, sticks).some((c) => c.otherAbove);
  if (!covered) return false;
  return hasSafeFirstMove(sticks) && solverWitness(sticks) !== null;
}

function validChildhood(sticks: Stick[]): boolean {
  if (!onBoard(sticks) || !unambiguous(sticks) || !densityOk(sticks, 10, 30)) return false;
  const base = sticks[0];
  const overBase = crossingsFor(base, sticks).length;
  if (overBase < 6) return false;
  return hasSafeFirstMove(sticks) && solverWitness(sticks) !== null;
}

/**
 * Rigid seeded transform (mirror/rotate/shift) of a fallback layout.
 * Crossings, layering and solver witness are invariant under it, but the
 * pile looks different per seed instead of replaying identical geometry.
 */
function transformedFallback(sticks: Stick[], seed: string): Stick[] {
  const rng = rngFromSeed(`fallback:${seed}`);
  for (let attempt = 0; attempt < 40; attempt++) {
    const mirror = rng() < 0.5 ? -1 : 1;
    const rot = (rng() - 0.5) * 0.7;
    const shiftX = (rng() - 0.5) * 6;
    const shiftY = (rng() - 0.5) * 6;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const moved = sticks.map((s) => {
      const dx = (s.cx - 50) * mirror;
      const dy = s.cy - 53;
      return {
        ...s,
        cx: 50 + dx * cos - dy * sin + shiftX,
        cy: 53 + dx * sin + dy * cos + shiftY,
        angle: (mirror > 0 ? s.angle : Math.PI - s.angle) + rot,
      };
    });
    if (onBoard(moved)) return moved;
  }
  return sticks;
}

/** Hand-authored deterministic fallback, used only if sampling exhausts attempts. */
export function fallbackPile(mode: Mode, seed: string): Pile {
  if (mode === 'childhood') {
    const sticks = [makeStick(0, 'base', 50, 56, 0, 0)];
    const specs: Array<[number, number, number]> = [
      [34, 50, 0.9], [42, 60, 2.2], [50, 48, 1.4], [58, 62, 0.5], [66, 50, 2.7],
      [38, 64, 1.9], [62, 44, 1.1], [46, 44, 2.9], [54, 66, 0.2], [70, 60, 1.7],
    ];
    specs.forEach(([x, y, a], i) => sticks.push(makeStick(i + 1, 'small', x, y, a, i + 1)));
    return { mode, seed, sticks: transformedFallback(sticks, seed) };
  }
  const sticks: Stick[] = [
    makeStick(0, 'queen', 50, 50, 0.6, 0),
    makeStick(1, 'small', 44, 44, 2.2, 12),
    makeStick(2, 'medium', 56, 40, 1.5, 5),
    makeStick(3, 'medium', 42, 60, 0.1, 8),
    makeStick(4, 'small', 62, 58, 2.8, 3),
    makeStick(5, 'small', 36, 38, 1.0, 9),
    makeStick(6, 'small', 58, 66, 2.0, 2),
    makeStick(7, 'small', 48, 34, 0.3, 10),
    makeStick(8, 'small', 66, 42, 1.8, 6),
    makeStick(9, 'small', 34, 56, 2.5, 4),
    makeStick(10, 'small', 52, 52, 1.2, 11),
    makeStick(11, 'small', 44, 68, 0.8, 7),
    makeStick(12, 'small', 64, 68, 2.4, 1),
  ];
  return { mode, seed, sticks: transformedFallback(sticks, seed) };
}

export function generatePile(mode: Mode, seed: string): Pile {
  const rng = rngFromSeed(`${mode}:${seed}`);
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const sticks = mode === 'classic' ? classicCandidate(rng) : childhoodCandidate(rng);
    const ok = mode === 'classic' ? validClassic(sticks) : validChildhood(sticks);
    if (ok) return { mode, seed, sticks };
  }
  return fallbackPile(mode, seed);
}
