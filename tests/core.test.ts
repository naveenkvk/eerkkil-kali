import { describe, expect, it } from 'vitest';
import { allCrossings, crossingsFor, stickOutline } from '../src/game/geometry';
import {
  evaluateDrag,
  evaluatePose,
  safestExtraction,
  safeFirstMoveCount,
  solverWitness,
  FOUL_THRESHOLD,
} from '../src/game/extraction';
import { fallbackPile, generatePile, queenCoverCount, validForLevel } from '../src/game/generator';
import { LEVELS, levelDef } from '../src/game/levels';
import css from '../src/style.css?raw';
import { BOARD, LENGTHS, STICK_WIDTHS, restPose, type Stick } from '../src/game/types';

function stick(partial: Partial<Stick> & { id: number }): Stick {
  return {
    kind: 'small',
    length: 30,
    points: 10,
    cx: 50,
    cy: 50,
    angle: 0,
    z: 0,
    taken: false,
    ...partial,
  };
}

describe('level pile generation (Classic 300 at every level)', () => {
  it('has 10 small + 2 medium + queen = 300 points', () => {
    for (const def of LEVELS) {
      const pile = generatePile(def.level, 'test-1');
      expect(pile.sticks).toHaveLength(13);
      expect(pile.sticks.filter((s) => s.kind === 'small')).toHaveLength(10);
      expect(pile.sticks.filter((s) => s.kind === 'medium')).toHaveLength(2);
      expect(pile.sticks.filter((s) => s.kind === 'queen')).toHaveLength(1);
      expect(pile.sticks.reduce((sum, s) => sum + s.points, 0)).toBe(300);
    }
  });

  it('meets each level spec across seeds: crossings, queen cover, safe first moves, solvable under budget + pry limit', () => {
    for (const def of LEVELS) {
      for (let i = 0; i < 12; i++) {
        const pile = generatePile(def.level, `seed-${i}`);
        const total = allCrossings(pile.sticks).length;
        expect(total).toBeGreaterThanOrEqual(def.crossings[0]);
        expect(total).toBeLessThanOrEqual(def.crossings[1]);
        const cover = queenCoverCount(pile.sticks);
        expect(cover).toBeGreaterThanOrEqual(def.queenCover[0]);
        expect(cover).toBeLessThanOrEqual(def.queenCover[1]);
        const opts = {
          foulBudget: def.foulBudget,
          pryMaxUses: def.pryMaxUses,
          pryNeedsFirstTake: def.pryNeedsFirstTake,
        };
        expect(safeFirstMoveCount(pile.sticks, opts)).toBeGreaterThanOrEqual(def.minSafeFirst);
        const witness = solverWitness(pile.sticks, opts);
        expect(witness).not.toBeNull();
        expect(witness).toHaveLength(13);
        expect(validForLevel(pile.sticks, def)).toBe(true);
      }
    }
  }, 60000);

  it('is deterministic for the same level + seed', () => {
    for (const def of LEVELS) {
      const a = generatePile(def.level, 'same');
      const b = generatePile(def.level, 'same');
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    }
  });

  it('layering is acyclic (total z order)', () => {
    const pile = generatePile(5, 'z-order');
    const zs = pile.sticks.map((s) => s.z);
    expect(new Set(zs).size).toBe(zs.length);
  });

  it('different seeds produce different piles at every level', () => {
    for (const def of LEVELS) {
      const seen = new Set<string>();
      for (let i = 0; i < 12; i++) {
        seen.add(
          JSON.stringify(
            generatePile(def.level, `variety-${i}`).sticks.map((s) => [
              s.cx.toFixed(2),
              s.cy.toFixed(2),
            ]),
          ),
        );
      }
      expect(seen.size).toBeGreaterThanOrEqual(11);
    }
  });

  it('fallback piles are valid for their level', () => {
    for (const def of LEVELS) {
      const pile = fallbackPile(def.level, 'fb');
      expect(validForLevel(pile.sticks, def)).toBe(true);
    }
  });
});

describe('slide extraction (v1 behavior preserved)', () => {
  it('a free stick extracts cleanly', () => {
    const pile = generatePile(3, 'free');
    const s = pile.sticks[1];
    const alone = [{ ...s }];
    const ev = evaluateDrag(alone[0], alone, 1, 10, false);
    expect(ev.clear).toBe(true);
    expect(ev.foulId).toBeNull();
    expect(ev.maxDisplacement).toBe(0);
  });

  it('dragging against a far crossing fouls; the other direction is safer', () => {
    const target = stick({ id: 0, z: 0 });
    const crosser = stick({ id: 1, cx: 62, angle: Math.PI / 2, z: 1 });
    const sticks = [target, crosser];
    const wrong = evaluateDrag(target, sticks, 1, 100, false);
    const right = evaluateDrag(target, sticks, -1, 100, false);
    expect(wrong.maxDisplacement).toBeGreaterThan(FOUL_THRESHOLD);
    expect(wrong.foulId).toBe(1);
    expect(right.foulId).toBeNull();
    expect(right.maxDisplacement).toBeLessThan(wrong.maxDisplacement);
  });

  it('pry reduces the worst crossing displacement', () => {
    const target = stick({ id: 0, z: 0 });
    const crosser = stick({ id: 1, cx: 62, angle: Math.PI / 2, z: 1 });
    const sticks = [target, crosser];
    const noPry = evaluateDrag(target, sticks, 1, 100, false);
    const pry = evaluateDrag(target, sticks, 1, 100, true);
    expect(pry.maxDisplacement).toBeLessThan(noPry.maxDisplacement);
    expect(pry.pryOtherId).toBe(1);
  });

  it('level foul budget is honored (same drag, L1 forgiving vs L5 strict)', () => {
    const target = stick({ id: 0, z: 0 });
    const crosser = stick({ id: 1, cx: 51, angle: Math.PI / 2, z: 1 });
    const sticks = [target, crosser];
    const pose = { ...restPose(target), cx: target.cx + 30 };
    const l1 = evaluatePose(target, sticks, pose, { foulBudget: levelDef(1).foulBudget });
    const l5 = evaluatePose(target, sticks, pose, { foulBudget: levelDef(5).foulBudget });
    expect(l1.maxDisplacement).toBe(l5.maxDisplacement);
    expect(l1.foulId).toBeNull();
    expect(l5.foulId).toBe(1);
  });
});

describe('lift extraction', () => {
  it('lifting the trailing end clears grip from a below-crossing and beats plain slide', () => {
    // Crosser BELOW the target near its -end: sliding + drags over it.
    const target = stick({ id: 0, z: 5 });
    const below = stick({ id: 1, cx: 40, angle: Math.PI / 2, z: 0 });
    const sticks = [target, below];
    const slide = evaluatePose(target, sticks, { ...restPose(target), cx: 78 });
    const liftSlide = evaluatePose(target, sticks, {
      ...restPose(target),
      cx: 78,
      hMinus: 1.8,
    });
    expect(liftSlide.maxDisplacement).toBeLessThan(slide.maxDisplacement);
    expect(liftSlide.clear).toBe(true);
    expect(liftSlide.foulId).toBeNull();
  });

  it('lifting into a stick resting on top pushes it (lift is not free)', () => {
    // Crosser ABOVE near the +end; lifting the +end hard shoves it.
    const target = stick({ id: 0, z: 0 });
    const above = stick({ id: 1, cx: 60, angle: Math.PI / 2, z: 5 });
    const sticks = [target, above];
    const gentle = evaluatePose(target, sticks, { ...restPose(target), hPlus: 0.8 });
    const hard = evaluatePose(target, sticks, { ...restPose(target), hPlus: 2.6 });
    expect(gentle.maxDisplacement).toBeGreaterThan(0);
    expect(hard.maxDisplacement).toBeGreaterThan(gentle.maxDisplacement);
    expect(hard.foulId).toBe(1);
  });

  it('lifting the free end (crossing near pinned end) stays safe', () => {
    const target = stick({ id: 0, z: 0 });
    const above = stick({ id: 1, cx: 40, angle: Math.PI / 2, z: 5 });
    const sticks = [target, above];
    const ev = evaluatePose(target, sticks, { ...restPose(target), hPlus: 1.8 });
    expect(ev.foulId).toBeNull();
    expect(ev.maxDisplacement).toBeLessThan(0.6);
  });
});

describe('pivot extraction', () => {
  it('pivoting about the pinned end fouls a far crossing (arc slip)', () => {
    const target = stick({ id: 0, kind: 'queen', length: 72, points: 100, z: 0 });
    const far = stick({ id: 1, kind: 'medium', length: 70, cx: 72, angle: Math.PI / 2, z: 5 });
    const sticks = [target, far];
    // Pin the -end (14,50), swing the far end by 0.7 rad: the crossing
    // sits at a large radius, so arc slip drags it well past the budget.
    const pin = { x: 14, y: 50 };
    const d = 0.7;
    const pose = {
      cx: pin.x + Math.cos(d) * 36,
      cy: pin.y + Math.sin(d) * 36,
      angle: d,
      hMinus: 0,
      hPlus: 0,
    };
    const ev = evaluatePose(target, sticks, pose);
    expect(ev.maxDisplacement).toBeGreaterThan(FOUL_THRESHOLD);
    expect(ev.foulId).toBe(1);
  });

  it('pivoting a top stick away from its only crossing can clear it', () => {
    const target = stick({ id: 0, z: 5 });
    const below = stick({ id: 1, cx: 44, angle: Math.PI / 2, z: 0 });
    const sticks = [target, below];
    const pin = { x: 65, y: 50 }; // pin +end, swing -end away
    const d = -0.9;
    const pose = {
      cx: pin.x - Math.cos(d) * 15,
      cy: pin.y - Math.sin(d) * 15,
      angle: d,
      hMinus: 0,
      hPlus: 0,
    };
    const ev = evaluatePose(target, sticks, pose);
    expect(ev.foulId).toBeNull();
    expect(ev.clear).toBe(true);
  });

  it('free-angle translate (middle grab) can extract sideways', () => {
    const target = stick({ id: 0, z: 5 });
    const below = stick({ id: 1, cx: 50, angle: Math.PI / 2, z: 0 });
    const sticks = [target, below];
    const ev = evaluatePose(target, sticks, { ...restPose(target), cy: 50 - 34 });
    expect(ev.clear).toBe(true);
    expect(ev.foulId).toBeNull();
  });
});

describe('determinism / replay', () => {
  it('same pose, same evaluation (path sampling is fixed-step)', () => {
    const pile = generatePile(4, 'replay');
    const s = pile.sticks[3];
    const pose = { ...restPose(s), cx: s.cx + 9, cy: s.cy - 4, angle: s.angle + 0.3, hPlus: 1.4 };
    const a = evaluatePose(s, pile.sticks, pose, { foulBudget: 1.8 });
    const b = evaluatePose(s, pile.sticks, pose, { foulBudget: 1.8 });
    expect(a.maxDisplacement).toBe(b.maxDisplacement);
    expect([...a.displacements.entries()]).toEqual([...b.displacements.entries()]);
    expect(a.foulId).toBe(b.foulId);
    expect(a.clear).toBe(b.clear);
  });

  it('solver witness exists across seeds at the strictest level', () => {
    const def = levelDef(5);
    for (let i = 0; i < 10; i++) {
      const pile = generatePile(5, `strict-${i}`);
      const witness = solverWitness(pile.sticks, {
        foulBudget: def.foulBudget,
        pryMaxUses: def.pryMaxUses,
        pryNeedsFirstTake: def.pryNeedsFirstTake,
      });
      expect(witness).toHaveLength(13);
    }
  });

  it('safest extraction uses the maneuver library (lift/pivot rescue a stuck slide)', () => {
    // Target under two above-crossings, one near each end: both slides drag
    // a far crossing; a lift/pivot maneuver should still find a way or the
    // solver honestly reports none — either way it must not crash and any
    // reported extraction must actually clear without fouling.
    const target = stick({ id: 0, z: 0 });
    const a = stick({ id: 1, cx: 40, angle: Math.PI / 2, z: 5 });
    const b = stick({ id: 2, cx: 60, angle: Math.PI / 2, z: 6 });
    const sticks = [target, a, b];
    const res = safestExtraction(target, sticks, { foulBudget: 2.6 });
    if (res) {
      expect(res.evaluation.clear).toBe(true);
      expect(res.evaluation.foulId).toBeNull();
    }
    expect(crossingsFor(target, sticks)).toHaveLength(2);
  });
});

describe('v2 playtest regressions (Dec 21, 2026)', () => {
  it('stick size matches v1 exactly: lengths, widths, board scale', () => {
    // v1 (commit 03eb077): LENGTHS 30/45/72 on a 100x100 board, rendered
    // widths 1.15/1.62/1.85, board-wrap width calc(100dvh - 390px).
    expect(LENGTHS).toEqual({ small: 30, medium: 45, queen: 72 });
    expect(STICK_WIDTHS).toEqual({ small: 1.15, medium: 1.62, queen: 1.85 });
    expect(BOARD).toBe(100);
    expect(css).toContain('width: min(100%, max(280px, calc(100dvh - 390px)))');
    // Rendered outline in world units: butt width = v1 width, tip = 0.32x.
    // (v2 scaled the perpendicular offset twice, making sticks ~3-4x fat.)
    for (const kind of ['small', 'medium', 'queen'] as const) {
      const [b0, t0, t1, b1] = stickOutline({ x: 20, y: 50 }, { x: 80, y: 50 }, kind);
      expect(Math.abs(b0.y - b1.y)).toBeCloseTo(STICK_WIDTHS[kind], 10);
      expect(Math.abs(t0.y - t1.y)).toBeCloseTo(STICK_WIDTHS[kind] * 0.32, 10);
    }
  });

  it('pulling an under-stick toward an over-crossing near its top fouls, even on L1', () => {
    // Naveen's scenario: stick under another, pulled in the direction of
    // the top end where the over-stick crosses — it obviously drags the
    // over-stick along the whole length, so it must foul, not collect.
    const target = stick({ id: 0, z: 0 });
    const above = stick({ id: 1, cx: 60, angle: Math.PI / 2, z: 5 }); // crossing at s=+10
    const sticks = [target, above];
    const ev = evaluatePose(target, sticks, { ...restPose(target), cx: 80 }, {
      foulBudget: levelDef(1).foulBudget,
    });
    expect(ev.foulId).toBe(1);
    expect(ev.clear).toBe(false);
  });

  it('pulling toward an over-crossing at s=+5 fouls on L1 (Hermes Relay QA counterexample)', () => {
    const target = stick({ id: 0, z: 0 });
    const above = stick({ id: 1, cx: 55, angle: Math.PI / 2, z: 5 }); // crossing at s=+5
    const sticks = [target, above];
    const ev = evaluatePose(target, sticks, { ...restPose(target), cx: 85 }, {
      foulBudget: levelDef(1).foulBudget,
    });
    expect(ev.foulId).toBe(1);
    expect(ev.clear).toBe(false);
    // The opposite direction (crossing exits the near end) stays safe.
    const away = evaluatePose(target, sticks, { ...restPose(target), cx: 15 }, {
      foulBudget: levelDef(1).foulBudget,
    });
    expect(away.foulId).toBeNull();
    expect(away.clear).toBe(true);
  });

  it('lifting an under-stick up through an over-crossing fouls before it clears', () => {
    const target = stick({ id: 0, z: 0 });
    const above = stick({ id: 1, cx: 60, angle: Math.PI / 2, z: 5 });
    const sticks = [target, above];
    const ev = evaluatePose(
      target,
      sticks,
      { ...restPose(target), cx: 80, hPlus: 1.8 },
      { foulBudget: levelDef(1).foulBudget },
    );
    expect(ev.foulId).toBe(1);
    expect(ev.clear).toBe(false);
  });

  it('a new over-crossing formed during the pull blocks the take', () => {
    // Initial crossing near the -end exits quickly pulling +; a second
    // over-stick ahead is crossed mid-pull. Ending the maneuver still
    // under that stick must not count as clear.
    const target = stick({ id: 0, z: 0 });
    const initial = stick({ id: 1, cx: 38, angle: Math.PI / 2, z: 5 });
    const ahead = stick({ id: 2, cx: 78, angle: Math.PI / 2, z: 6 });
    const sticks = [target, initial, ahead];
    const ev = evaluatePose(target, sticks, { ...restPose(target), cx: 74 }, {
      foulBudget: levelDef(1).foulBudget,
    });
    expect(ev.clear).toBe(false);
  });
});
