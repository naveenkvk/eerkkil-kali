import { crossingsFor, segmentCrossing } from './geometry';
import { heightAt, restPose, type Pose, type Stick } from './types';

/**
 * Deterministic extraction model (no physics engine), v2.
 *
 * A maneuver is a target Pose (center, angle, height per end). Evaluation
 * integrates modeled displacement along a canonical path from the rest pose
 * to the target pose — heights ramp first (lift), then the stick translates /
 * pivots at full height — sampled at fixed steps, so the same pose always
 * yields the same evaluation (replayable, unit-testable, drag-back cancels).
 *
 * While the moving stick still crosses another stick in plan view, that
 * crossing grips: displacement accumulates at a rate per unit of slip
 * (material-point movement at the crossing). Sticks resting ON TOP press
 * down (more friction), sticks below drag less, near-parallel crossings grip
 * more. Grip scales down as the stick's height at the crossing rises and
 * reaches zero once the height clears the crossing stick (CLEAR_HEIGHT).
 * Lifting is not free, though: raising the stick into a stick resting on
 * top pushes that stick, accumulating displacement per unit of height
 * gained at the crossing. Lift the end that is on top; lift gently.
 *
 * If any other stick's displacement passes the level's foul budget, it
 * "moved" — anangi! — and the turn ends.
 */
export const FOUL_THRESHOLD = 2.0;
// Raised 0.10 -> 0.18 after v2 playtest (Dec 21, 2026): at 0.10, pulling
// an under-stick toward an over-crossing near its top end dragged that
// stick along nearly the whole length yet stayed under even the L1 budget
// (disp ~2.04 vs 2.6) and collected; Hermes' Relay QA then showed 0.16
// still let a crossing at s=+5 traverse ~20 units at disp 2.58 < 2.6.
// At 0.18, dragging an under-stick through an over-crossing at s>=+5
// fouls on every level. Direction/order (take the top stick first, or
// pull so the crossing exits the near end) is the decision.
const RATE_ABOVE = 0.18;
// Raised 0.05 -> 0.08 in v1 (Dots balance review): below-crossings must drag
// enough that direction and order stay real decisions.
const RATE_BELOW = 0.08;
/** Height at a crossing that fully clears the crossing stick's grip. */
export const CLEAR_HEIGHT = 1.0;
/** Max lift height of one end (gesture/step clamp). */
export const MAX_LIFT = 2.6;
/**
 * Lift-push wedging coefficient: displacement = LIFT_PUSH_WEDGE * h^2 for
 * height h gained at a crossing under a stick resting on top. Quadratic,
 * so a small lift into the gap is cheap but approaching CLEAR_HEIGHT (1.0)
 * shoves the over-stick by 3.2 — past every level's foul budget. At the
 * old linear 1.1/unit, reaching clear height cost only ~1.1 and any
 * under-stick could be lifted straight through the stick on top of it.
 */
const LIFT_PUSH_WEDGE = 3.2;
/** Pry lifts the stick over one crossing: that crossing barely grips. */
export const PRY_FACTOR = 0.12;

export interface PoseEvaluation {
  pose: Pose;
  /** Modeled displacement per other stick id. */
  displacements: Map<number, number>;
  maxDisplacement: number;
  /** Stick that moved too much, if any (the worst offender). */
  foulId: number | null;
  /** Crossing the pry was applied to, if pry was armed. */
  pryOtherId: number | null;
  /** True when the stick has come fully clear of the pile. */
  clear: boolean;
}

export interface EvalOptions {
  pryArmed?: boolean;
  foulBudget?: number;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function angleDelta(from: number, to: number): number {
  let d = to - from;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Canonical sampled path: lift first, then translate/pivot at full height. */
function canonicalPath(rest: Pose, target: Pose, length: number): Pose[] {
  const poses: Pose[] = [rest];
  const maxH = Math.max(Math.abs(target.hMinus), Math.abs(target.hPlus));
  const liftSteps = Math.min(40, Math.ceil(maxH / 0.12));
  for (let i = 1; i <= liftSteps; i++) {
    const t = i / liftSteps;
    poses.push({ ...rest, hMinus: target.hMinus * t, hPlus: target.hPlus * t });
  }
  const translation = Math.hypot(target.cx - rest.cx, target.cy - rest.cy);
  const arc = Math.abs(angleDelta(rest.angle, target.angle)) * (length / 2);
  const moveSteps = Math.min(90, Math.ceil(Math.max(translation, arc) / 1.0));
  const dAngle = angleDelta(rest.angle, target.angle);
  for (let i = 1; i <= moveSteps; i++) {
    const t = i / moveSteps;
    poses.push({
      cx: rest.cx + (target.cx - rest.cx) * t,
      cy: rest.cy + (target.cy - rest.cy) * t,
      angle: rest.angle + dAngle * t,
      hMinus: target.hMinus,
      hPlus: target.hPlus,
    });
  }
  if (poses.length === 1) poses.push(target);
  return poses;
}

export function evaluatePose(
  stick: Stick,
  sticks: Stick[],
  target: Pose,
  opts: EvalOptions = {},
): PoseEvaluation {
  const budget = opts.foulBudget ?? FOUL_THRESHOLD;
  const rest = restPose(stick);
  const others = sticks.filter((s) => s.id !== stick.id && !s.taken);
  const initialCrossingIds = new Set(crossingsFor(stick, sticks).map((c) => c.otherId));
  const initialCrossings = initialCrossingIds.size;
  const path = canonicalPath(rest, target, stick.length);
  const raw = new Map<number, number>();
  // Crossing position along the moving stick at the previous sampled pose.
  const prevS = new Map<number, number>();
  const prevHeight = new Map<number, number>();

  for (let i = 1; i < path.length; i++) {
    const prev = path[i - 1];
    const curr = path[i];
    const posed: Stick = { ...stick, cx: curr.cx, cy: curr.cy, angle: curr.angle };
    for (const other of others) {
      const c = segmentCrossing(posed, other);
      if (!c) {
        prevS.delete(other.id);
        prevHeight.delete(other.id);
        continue;
      }
      const otherAbove = other.z > stick.z;
      const height = heightAt(curr, stick.length, c.sA);
      const contactFactor = clamp01(1 - height / CLEAR_HEIGHT);
      const grip = 1.15 - 0.3 * c.sinAngle; // near-parallel grips more
      const rate = (otherAbove ? RATE_ABOVE : RATE_BELOW) * grip;
      let disp = raw.get(other.id) ?? 0;

      // Slip: movement of the material point that sat at the crossing.
      const sPrev = prevS.get(other.id) ?? c.sA;
      const pPrev = {
        x: prev.cx + Math.cos(prev.angle) * sPrev,
        y: prev.cy + Math.sin(prev.angle) * sPrev,
      };
      const pCurr = {
        x: curr.cx + Math.cos(curr.angle) * sPrev,
        y: curr.cy + Math.sin(curr.angle) * sPrev,
      };
      const slip = Math.hypot(pCurr.x - pPrev.x, pCurr.y - pPrev.y);
      disp += rate * contactFactor * slip;

      // Lift push: raising into a stick resting on top wedges it upward;
      // displacement grows quadratically with height at the crossing, so
      // fouling happens before the height can clear the over-stick.
      if (otherAbove) {
        const hPrev = prevHeight.get(other.id) ?? heightAt(prev, stick.length, sPrev);
        if (height > hPrev) disp += LIFT_PUSH_WEDGE * (height * height - hPrev * hPrev);
      }

      raw.set(other.id, disp);
      prevS.set(other.id, c.sA);
      prevHeight.set(other.id, height);
    }
  }

  let pryOtherId: number | null = null;
  if (opts.pryArmed && raw.size > 0) {
    // The helper stick lifts over the single worst crossing.
    let worstId: number | null = null;
    let worstDisp = 0;
    for (const [id, disp] of raw) {
      if (disp > worstDisp) {
        worstDisp = disp;
        worstId = id;
      }
    }
    if (worstId !== null && worstDisp > 0) {
      raw.set(worstId, worstDisp * PRY_FACTOR);
      pryOtherId = worstId;
    }
  }

  let maxDisplacement = 0;
  let foulId: number | null = null;
  for (const [id, disp] of raw) {
    if (disp > maxDisplacement) {
      maxDisplacement = disp;
      foulId = disp > budget ? id : foulId;
    }
  }
  if (maxDisplacement <= budget) foulId = null;

  // Clear: every crossing the stick STARTED with has exited or is cleared
  // by height, and the stick has actually moved out, not just twitched.
  // A NEW crossing formed during the maneuver with a stick resting ON TOP
  // also blocks the take while the moving stick is still under it (height
  // below CLEAR_HEIGHT): ending a pull wedged under a stick you just ran
  // into is not "clear", however brief the contact was. New overlaps with
  // sticks BELOW don't block — the moving stick lies on top and lifts
  // away. A stick that started free must travel further to count.
  const posedFinal: Stick = { ...stick, cx: target.cx, cy: target.cy, angle: target.angle };
  let planCrossings = 0;
  let heightClearedCrossings = 0;
  let blockedByNewAboveCrossing = false;
  for (const other of others) {
    const c = segmentCrossing(posedFinal, other);
    if (!c) continue;
    const heightCleared = heightAt(target, stick.length, c.sA) >= CLEAR_HEIGHT;
    if (initialCrossingIds.has(other.id)) {
      planCrossings++;
      if (heightCleared) heightClearedCrossings++;
    } else if (other.z > stick.z && !heightCleared) {
      blockedByNewAboveCrossing = true;
    }
  }
  const moved =
    Math.hypot(target.cx - rest.cx, target.cy - rest.cy) +
    Math.abs(angleDelta(rest.angle, target.angle)) * (stick.length / 2);
  const movedNeeded = initialCrossings > 0 ? 2.5 : 8;
  const clear =
    foulId === null &&
    !blockedByNewAboveCrossing &&
    moved >= movedNeeded &&
    (planCrossings === 0 || heightClearedCrossings === planCrossings);

  return { pose: target, displacements: raw, maxDisplacement, foulId, pryOtherId, clear };
}

// ---------- Slide compatibility (v1 axis drag) ----------

export interface DragEvaluation extends PoseEvaluation {
  dir: 1 | -1;
  progress: number;
  requiredProgress: number;
}

export function slidePose(stick: Stick, dir: 1 | -1, progress: number): Pose {
  const rest = restPose(stick);
  return {
    ...rest,
    cx: rest.cx + Math.cos(stick.angle) * dir * progress,
    cy: rest.cy + Math.sin(stick.angle) * dir * progress,
  };
}

export function requiredSlideProgress(stick: Stick, sticks: Stick[], dir: 1 | -1): number {
  const crossings = crossingsFor(stick, sticks);
  if (crossings.length === 0) return 10;
  const half = stick.length / 2;
  return Math.max(...crossings.map((c) => (dir > 0 ? c.s + half : half - c.s))) + 3;
}

export function evaluateDrag(
  stick: Stick,
  sticks: Stick[],
  dir: 1 | -1,
  progress: number,
  pryArmed: boolean,
  foulBudget: number = FOUL_THRESHOLD,
): DragEvaluation {
  const ev = evaluatePose(stick, sticks, slidePose(stick, dir, progress), {
    pryArmed,
    foulBudget,
  });
  return { ...ev, dir, progress, requiredProgress: requiredSlideProgress(stick, sticks, dir) };
}

// ---------- Maneuver library + solver ----------

export type ManeuverKind = 'slide' | 'lift-slide' | 'pivot-slide';

export interface Maneuver {
  kind: ManeuverKind;
  pose: Pose;
}

function pivotPose(stick: Stick, pinnedEnd: 1 | -1, dAngle: number): Pose {
  const rest = restPose(stick);
  const half = stick.length / 2;
  const pin = {
    x: rest.cx + Math.cos(rest.angle) * pinnedEnd * half,
    y: rest.cy + Math.sin(rest.angle) * pinnedEnd * half,
  };
  const angle = rest.angle + dAngle;
  return {
    cx: pin.x - Math.cos(angle) * pinnedEnd * half,
    cy: pin.y - Math.sin(angle) * pinnedEnd * half,
    angle,
    hMinus: 0,
    hPlus: 0,
  };
}

function translatePose(pose: Pose, angle: number, dir: 1 | -1, dist: number): Pose {
  return {
    ...pose,
    cx: pose.cx + Math.cos(angle) * dir * dist,
    cy: pose.cy + Math.sin(angle) * dir * dist,
  };
}

/** Candidate full-extraction maneuvers the solver (and a good player) can use. */
export function maneuverLibrary(stick: Stick, sticks: Stick[]): Maneuver[] {
  const rest = restPose(stick);
  const out: Maneuver[] = [];
  for (const dir of [1, -1] as const) {
    out.push({ kind: 'slide', pose: slidePose(stick, dir, requiredSlideProgress(stick, sticks, dir)) });
  }
  // Lift one end, then slide either way (trailing-end lift lets crossings
  // slip off the raised end; leading-end lift pulls the raised end out).
  for (const end of [1, -1] as const) {
    const lifted: Pose = { ...rest, hMinus: end === -1 ? 1.8 : 0, hPlus: end === 1 ? 1.8 : 0 };
    for (const dir of [1, -1] as const) {
      const dist = requiredSlideProgress(stick, sticks, dir);
      out.push({ kind: 'lift-slide', pose: translatePose(lifted, stick.angle, dir, dist) });
    }
  }
  // Pivot about a pinned end, then slide along the new axis either way.
  for (const pinned of [1, -1] as const) {
    for (const sign of [1, -1] as const) {
      const pivoted = pivotPose(stick, pinned, sign * 0.55);
      for (const dir of [1, -1] as const) {
        out.push({
          kind: 'pivot-slide',
          pose: translatePose(pivoted, pivoted.angle, dir, stick.length * 0.75),
        });
      }
    }
  }
  return out;
}

export interface SafestResult {
  evaluation: PoseEvaluation;
  maneuver: ManeuverKind;
}

/**
 * Least-displacement safe full extraction for a stick across the maneuver
 * library, or null if every maneuver fouls (or fails to come clear).
 */
export function safestExtraction(
  stick: Stick,
  sticks: Stick[],
  opts: EvalOptions = {},
): SafestResult | null {
  // Phase-pruned search: slide first, then lift-slide, then pivot-slide.
  // If a phase yields a safe extraction we take its best and stop — this
  // keeps the solver fast enough to run inside pile generation, and the
  // witness only needs existence, not global optimality.
  const library = maneuverLibrary(stick, sticks);
  for (const kind of ['slide', 'lift-slide', 'pivot-slide'] as const) {
    let best: SafestResult | null = null;
    for (const maneuver of library) {
      if (maneuver.kind !== kind) continue;
      const ev = evaluatePose(stick, sticks, maneuver.pose, opts);
      if (ev.foulId === null && ev.clear) {
        if (!best || ev.maxDisplacement < best.evaluation.maxDisplacement) {
          best = { evaluation: ev, maneuver: maneuver.kind };
        }
      }
    }
    if (best) return best;
  }
  return null;
}

export interface SolverOptions {
  foulBudget?: number;
  /** Max pry uses across the whole clear (Infinity = unlimited). */
  pryMaxUses?: number;
  /** Pry only becomes available after the first take. */
  pryNeedsFirstTake?: boolean;
}

function pryAvailable(opts: SolverOptions, takenCount: number, pryUsed: number): boolean {
  if (pryUsed >= (opts.pryMaxUses ?? Infinity)) return false;
  if ((opts.pryNeedsFirstTake ?? true) && takenCount === 0) return false;
  return true;
}

/**
 * Greedy solver witness: repeatedly take the safest stick, spending pry
 * only when no stick is extractable without it (respecting the level's
 * pry limit). Returns the order of stick ids, or null if it gets stuck.
 * Used to guarantee generated piles are clearable under level rules.
 */
export interface SolverWitness {
  order: number[];
  /** Sticks safely extractable as the first move (under level pry rules). */
  safeFirstCount: number;
}

export function solverWitnessDetailed(
  sticks: Stick[],
  opts: SolverOptions = {},
): SolverWitness | null {
  const sim = sticks.map((s) => ({ ...s }));
  const order: number[] = [];
  let pryUsed = 0;
  let safeFirstCount = 0;
  for (;;) {
    const remaining = sim.filter((s) => !s.taken);
    if (remaining.length === 0) return { order, safeFirstCount };
    let bestStick: Stick | null = null;
    let bestDisp = Infinity;
    let safeCount = 0;
    for (const s of remaining) {
      const res = safestExtraction(s, sim, { foulBudget: opts.foulBudget });
      if (res) {
        safeCount++;
        if (res.evaluation.maxDisplacement < bestDisp) {
          bestDisp = res.evaluation.maxDisplacement;
          bestStick = s;
        }
      }
    }
    if (order.length === 0) {
      // First-move safety counts pry if the level allows it from the start.
      safeFirstCount = pryAvailable(opts, 0, 0)
        ? remaining.filter(
            (s) =>
              safestExtraction(s, sim, { foulBudget: opts.foulBudget, pryArmed: true }) !== null,
          ).length
        : safeCount;
    }
    if (!bestStick && pryAvailable(opts, order.length, pryUsed)) {
      for (const s of remaining) {
        const res = safestExtraction(s, sim, { foulBudget: opts.foulBudget, pryArmed: true });
        if (res && res.evaluation.maxDisplacement < bestDisp) {
          bestDisp = res.evaluation.maxDisplacement;
          bestStick = s;
        }
      }
      if (bestStick) pryUsed++;
    }
    if (!bestStick) return null;
    bestStick.taken = true;
    order.push(bestStick.id);
  }
}

export function solverWitness(sticks: Stick[], opts: SolverOptions = {}): number[] | null {
  return solverWitnessDetailed(sticks, opts)?.order ?? null;
}

/** How many sticks can be safely taken as the very first move. */
export function safeFirstMoveCount(sticks: Stick[], opts: SolverOptions = {}): number {
  const pryArmed = pryAvailable(opts, 0, 0);
  return sticks.filter(
    (s) => !s.taken && safestExtraction(s, sticks, { foulBudget: opts.foulBudget, pryArmed }) !== null,
  ).length;
}

export function hasSafeFirstMove(sticks: Stick[], opts: SolverOptions = {}): boolean {
  return safeFirstMoveCount(sticks, opts) > 0;
}
