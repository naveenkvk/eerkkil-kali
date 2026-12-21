/**
 * Five difficulty levels, Classic 300 scoring throughout (v2).
 * Approved by Naveen Dec 21, 2026. Targets/budgets are tuned-not-proven
 * until playtested; expect a retune round.
 */
export interface LevelDef {
  level: number;
  /** Total crossings in the generated pile. */
  crossings: [number, number];
  /** Sticks crossing over the queen. */
  queenCover: [number, number];
  /** Minimum sticks safely extractable as the first move. */
  minSafeFirst: number;
  /** Modeled displacement that counts as "moved" (anangi). */
  foulBudget: number;
  /** Pry rule: max uses per toss (Infinity = unlimited) and whether a
   *  first take is required before pry becomes available. */
  pryMaxUses: number;
  pryNeedsFirstTake: boolean;
  /** Score in one toss that passes the level and unlocks the next. */
  passTarget: number;
  /** Placement spread (world units) used by the pile generator. */
  spread: number;
}

export const LEVELS: LevelDef[] = [
  {
    level: 1,
    crossings: [10, 16],
    queenCover: [1, 1],
    minSafeFirst: 6,
    foulBudget: 2.6,
    pryMaxUses: Infinity,
    pryNeedsFirstTake: false,
    passTarget: 120,
    spread: 30,
  },
  {
    level: 2,
    crossings: [14, 20],
    queenCover: [1, 2],
    minSafeFirst: 5,
    foulBudget: 2.3,
    pryMaxUses: Infinity,
    pryNeedsFirstTake: true,
    passTarget: 170,
    spread: 27,
  },
  {
    level: 3,
    crossings: [18, 25],
    queenCover: [2, 2],
    minSafeFirst: 4,
    foulBudget: 2.0,
    pryMaxUses: Infinity,
    pryNeedsFirstTake: true,
    passTarget: 210,
    spread: 24,
  },
  {
    level: 4,
    crossings: [22, 29],
    queenCover: [2, 3],
    minSafeFirst: 3,
    foulBudget: 1.8,
    pryMaxUses: 3,
    pryNeedsFirstTake: true,
    passTarget: 250,
    spread: 20,
  },
  {
    level: 5,
    crossings: [26, 34],
    // Spec: queen covered by >= 3. The generator caps cover at 7 so the
    // queen stays readable in the densest piles (within spec, noted in report).
    queenCover: [3, 7],
    minSafeFirst: 2,
    foulBudget: 1.6,
    pryMaxUses: 1,
    pryNeedsFirstTake: true,
    passTarget: 270,
    spread: 16,
  },
];

export function levelDef(level: number): LevelDef {
  return LEVELS[Math.max(1, Math.min(LEVELS.length, level)) - 1];
}
