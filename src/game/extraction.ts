import { crossingsFor } from './geometry';
import type { Stick } from './types';

/**
 * Deterministic extraction model (no physics engine).
 *
 * Sliding a stick along its axis drags against every stick crossing it.
 * Each crossing stick accumulates a modeled displacement while contact
 * lasts: sticks resting ON TOP press down (more friction), sticks below
 * drag less, and near-parallel crossings grip more than perpendicular ones.
 * A crossing ends when it slides off the trailing end of the moving stick,
 * so direction matters: drag so crossings exit the near end quickly.
 * If any other stick's displacement passes FOUL_THRESHOLD, it "moved" —
 * anangi! — and the turn ends.
 */
export const FOUL_THRESHOLD = 2.0;
const RATE_ABOVE = 0.10;
// Raised 0.05 -> 0.08 (Dots balance review): at 0.05, top-first order
// cleared every probed seed without Pry; below-crossings must drag enough
// that direction and order stay real decisions. Solver witness still
// guarantees every generated pile is clearable.
const RATE_BELOW = 0.08;
/** Pry lifts the stick over one crossing: that crossing barely grips. */
export const PRY_FACTOR = 0.12;

export interface DragEvaluation {
  dir: 1 | -1;
  progress: number;
  /** Modeled displacement per other stick id. */
  displacements: Map<number, number>;
  maxDisplacement: number;
  /** Stick that moved too much, if any. */
  foulId: number | null;
  /** Crossing the pry was applied to, if pry was armed. */
  pryOtherId: number | null;
  /** Progress needed for the stick to come fully clear. */
  requiredProgress: number;
  clear: boolean;
}

export function evaluateDrag(
  stick: Stick,
  sticks: Stick[],
  dir: 1 | -1,
  progress: number,
  pryArmed: boolean,
): DragEvaluation {
  const crossings = crossingsFor(stick, sticks);
  const half = stick.length / 2;
  interface Raw {
    otherId: number;
    disp: number;
    exit: number;
  }
  const raw: Raw[] = crossings.map((c) => {
    // Contact ends when the crossing point slides off the trailing end.
    const exit = dir > 0 ? c.s + half : half - c.s;
    const contact = Math.min(progress, Math.max(exit, 0));
    const base = c.otherAbove ? RATE_ABOVE : RATE_BELOW;
    const grip = 1.15 - 0.3 * c.sinAngle; // near-parallel grips more
    return { otherId: c.otherId, disp: base * grip * contact, exit };
  });

  let pryOtherId: number | null = null;
  if (pryArmed && raw.length > 0) {
    // The helper stick lifts over the single worst crossing.
    const worst = raw.reduce((m, r) => (r.disp > m.disp ? r : m), raw[0]);
    worst.disp *= PRY_FACTOR;
    pryOtherId = worst.otherId;
  }

  const displacements = new Map<number, number>();
  let maxDisplacement = 0;
  let foulId: number | null = null;
  for (const r of raw) {
    displacements.set(r.otherId, r.disp);
    if (r.disp > maxDisplacement) maxDisplacement = r.disp;
    if (r.disp > FOUL_THRESHOLD && foulId === null) foulId = r.otherId;
  }

  const requiredProgress =
    crossings.length === 0 ? 10 : Math.max(...raw.map((r) => r.exit)) + 2;
  return {
    dir,
    progress,
    displacements,
    maxDisplacement,
    foulId,
    pryOtherId,
    requiredProgress,
    clear: progress >= requiredProgress && foulId === null,
  };
}

/** Best (least displacement at full extraction) direction for a stick, or null if both foul. */
export function safestExtraction(
  stick: Stick,
  sticks: Stick[],
  pryArmed: boolean,
): DragEvaluation | null {
  let best: DragEvaluation | null = null;
  for (const dir of [1, -1] as const) {
    // Evaluate at a large progress; displacement saturates once contact ends.
    const probe = evaluateDrag(stick, sticks, dir, 1000, pryArmed);
    const full = evaluateDrag(stick, sticks, dir, probe.requiredProgress, pryArmed);
    if (full.foulId === null && (!best || full.maxDisplacement < best.maxDisplacement)) {
      best = full;
    }
  }
  return best;
}

/**
 * Greedy solver witness: repeatedly take the safest collectible stick
 * (pry available after the first take). Returns the order of stick ids,
 * or null if it gets stuck. Used to guarantee generated piles are clearable.
 */
export function solverWitness(sticks: Stick[]): number[] | null {
  const sim = sticks.map((s) => ({ ...s }));
  const order: number[] = [];
  for (;;) {
    const remaining = sim.filter((s) => !s.taken && s.kind !== 'base');
    if (remaining.length === 0) return order;
    let bestStick: Stick | null = null;
    let bestDisp = Infinity;
    for (const s of remaining) {
      const ev = safestExtraction(s, sim, order.length > 0);
      if (ev && ev.maxDisplacement < bestDisp) {
        bestDisp = ev.maxDisplacement;
        bestStick = s;
      }
    }
    if (!bestStick) return null;
    bestStick.taken = true;
    order.push(bestStick.id);
  }
}

export function hasSafeFirstMove(sticks: Stick[]): boolean {
  return sticks.some(
    (s) => !s.taken && s.kind !== 'base' && safestExtraction(s, sticks, false) !== null,
  );
}
