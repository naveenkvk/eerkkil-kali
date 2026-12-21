import { describe, expect, it } from 'vitest';
import { crossingsFor } from '../src/game/geometry';
import { evaluateDrag, hasSafeFirstMove, solverWitness, FOUL_THRESHOLD } from '../src/game/extraction';
import { fallbackPile, generatePile } from '../src/game/generator';

describe('classic pile generation', () => {
  it('has 10 small + 2 medium + queen = 300 points', () => {
    const pile = generatePile('classic', 'test-1');
    expect(pile.sticks).toHaveLength(13);
    expect(pile.sticks.filter((s) => s.kind === 'small')).toHaveLength(10);
    expect(pile.sticks.filter((s) => s.kind === 'medium')).toHaveLength(2);
    expect(pile.sticks.filter((s) => s.kind === 'queen')).toHaveLength(1);
    expect(pile.sticks.reduce((sum, s) => sum + s.points, 0)).toBe(300);
  });

  it('queen is covered, a safe first move exists, and a full solution exists across seeds', () => {
    for (let i = 0; i < 60; i++) {
      const pile = generatePile('classic', `seed-${i}`);
      const queen = pile.sticks.find((s) => s.kind === 'queen')!;
      expect(crossingsFor(queen, pile.sticks).some((c) => c.otherAbove)).toBe(true);
      expect(hasSafeFirstMove(pile.sticks)).toBe(true);
      const witness = solverWitness(pile.sticks);
      expect(witness).not.toBeNull();
      expect(witness).toHaveLength(13);
    }
  });

  it('is deterministic for the same seed', () => {
    const a = generatePile('classic', 'same');
    const b = generatePile('classic', 'same');
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('layering is acyclic (total z order)', () => {
    const pile = generatePile('classic', 'z-order');
    const zs = pile.sticks.map((s) => s.z);
    expect(new Set(zs).size).toBe(zs.length);
  });
});

describe('childhood pile generation', () => {
  it('has a base plus 10 small sticks, clearable, base never collectible', () => {
    for (let i = 0; i < 40; i++) {
      const pile = generatePile('childhood', `kid-${i}`);
      expect(pile.sticks).toHaveLength(11);
      const base = pile.sticks.find((s) => s.kind === 'base')!;
      expect(crossingsFor(base, pile.sticks).length).toBeGreaterThanOrEqual(6);
      const witness = solverWitness(pile.sticks);
      expect(witness).not.toBeNull();
      expect(witness).toHaveLength(10);
      expect(witness).not.toContain(base.id);
    }
  });
});

describe('extraction rules', () => {
  it('a free stick extracts cleanly', () => {
    const pile = generatePile('classic', 'free');
    const stick = pile.sticks[1];
    const alone = [{ ...stick }];
    const ev = evaluateDrag(alone[0], alone, 1, 10, false);
    expect(ev.clear).toBe(true);
    expect(ev.foulId).toBeNull();
    expect(ev.maxDisplacement).toBe(0);
  });

  it('dragging against a far crossing fouls; the other direction is safer', () => {
    // Small stick crossed near its +end by a stick above it.
    const target = { id: 0, kind: 'small' as const, length: 30, points: 10, cx: 50, cy: 50, angle: 0, z: 0, taken: false };
    const crosser = { id: 1, kind: 'small' as const, length: 30, points: 10, cx: 62, cy: 50, angle: Math.PI / 2, z: 1, taken: false };
    const sticks = [target, crosser];
    const wrong = evaluateDrag(target, sticks, 1, 100, false);
    const right = evaluateDrag(target, sticks, -1, 100, false);
    expect(wrong.maxDisplacement).toBeGreaterThan(FOUL_THRESHOLD);
    expect(wrong.foulId).toBe(1);
    expect(right.foulId).toBeNull();
    expect(right.maxDisplacement).toBeLessThan(wrong.maxDisplacement);
  });

  it('pry reduces the worst crossing displacement', () => {
    const target = { id: 0, kind: 'small' as const, length: 30, points: 10, cx: 50, cy: 50, angle: 0, z: 0, taken: false };
    const crosser = { id: 1, kind: 'small' as const, length: 30, points: 10, cx: 62, cy: 50, angle: Math.PI / 2, z: 1, taken: false };
    const sticks = [target, crosser];
    const noPry = evaluateDrag(target, sticks, 1, 100, false);
    const pry = evaluateDrag(target, sticks, 1, 100, true);
    expect(pry.maxDisplacement).toBeLessThan(noPry.maxDisplacement);
    expect(pry.pryOtherId).toBe(1);
  });

  it('replay determinism: same inputs, same evaluation', () => {
    const pile = generatePile('classic', 'replay');
    const stick = pile.sticks[3];
    const a = evaluateDrag(stick, pile.sticks, 1, 12, false);
    const b = evaluateDrag(stick, pile.sticks, 1, 12, false);
    expect(a.maxDisplacement).toBe(b.maxDisplacement);
    expect([...a.displacements.entries()]).toEqual([...b.displacements.entries()]);
  });
});

describe('fallback piles', () => {
  it('classic fallback is clearable with queen covered', () => {
    const pile = fallbackPile('classic', 'fb');
    const queen = pile.sticks.find((s) => s.kind === 'queen')!;
    expect(crossingsFor(queen, pile.sticks).some((c) => c.otherAbove)).toBe(true);
    expect(solverWitness(pile.sticks)).toHaveLength(13);
  });
  it('childhood fallback is clearable', () => {
    const pile = fallbackPile('childhood', 'fb');
    expect(solverWitness(pile.sticks)).toHaveLength(10);
  });
});

describe('generator variety', () => {
  it('different seeds produce different piles (not the fallback)', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 20; i++) {
      seen.add(JSON.stringify(generatePile('classic', `variety-${i}`).sticks.map((s) => [s.cx.toFixed(2), s.cy.toFixed(2)])));
    }
    expect(seen.size).toBeGreaterThanOrEqual(18);
  });

  it('childhood seeds produce varied piles, not a repeated fallback', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 100; i++) {
      const pile = generatePile('childhood', `review-${i}`);
      seen.add(JSON.stringify(pile.sticks.map((s) => [s.cx.toFixed(2), s.cy.toFixed(2), s.angle.toFixed(3)])));
      const base = pile.sticks.find((s) => s.kind === 'base')!;
      expect(crossingsFor(base, pile.sticks).length).toBeGreaterThanOrEqual(6);
      expect(solverWitness(pile.sticks)).toHaveLength(10);
    }
    expect(seen.size).toBeGreaterThanOrEqual(98);
  });

  it('fallback piles vary by seed while staying clearable', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const pile = fallbackPile('childhood', `fb-${i}`);
      seen.add(JSON.stringify(pile.sticks.map((s) => [s.cx.toFixed(2), s.cy.toFixed(2)])));
      expect(solverWitness(pile.sticks)).toHaveLength(10);
    }
    expect(seen.size).toBeGreaterThanOrEqual(18);
  });
});
