import { STICK_WIDTHS, type Stick, type StickKind } from './types';

export interface Pt {
  x: number;
  y: number;
}

export function endpoints(s: Stick): [Pt, Pt] {
  const dx = Math.cos(s.angle) * (s.length / 2);
  const dy = Math.sin(s.angle) * (s.length / 2);
  return [
    { x: s.cx - dx, y: s.cy - dy },
    { x: s.cx + dx, y: s.cy + dy },
  ];
}

export interface Crossing {
  aId: number;
  bId: number;
  /** Position along stick a, -length/2 .. +length/2. */
  sA: number;
  sB: number;
  /** sin of the angle between the sticks (1 = perpendicular). */
  sinAngle: number;
  point: Pt;
}

/** Segment intersection; returns null unless the segments cross in their interiors. */
export function segmentCrossing(a: Stick, b: Stick): Crossing | null {
  const [a0, a1] = endpoints(a);
  const [b0, b1] = endpoints(b);
  const d1x = a1.x - a0.x;
  const d1y = a1.y - a0.y;
  const d2x = b1.x - b0.x;
  const d2y = b1.y - b0.y;
  const denom = d1x * d2y - d1y * d2x;
  if (Math.abs(denom) < 1e-9) return null;
  const t = ((b0.x - a0.x) * d2y - (b0.y - a0.y) * d2x) / denom;
  const u = ((b0.x - a0.x) * d1y - (b0.y - a0.y) * d1x) / denom;
  // Interior only: a touch exactly at a tip is not a resting contact.
  if (t <= 0.02 || t >= 0.98 || u <= 0.02 || u >= 0.98) return null;
  const sinAngle = Math.abs(Math.sin(a.angle - b.angle));
  return {
    aId: a.id,
    bId: b.id,
    sA: (t - 0.5) * a.length,
    sB: (u - 0.5) * b.length,
    sinAngle,
    point: { x: a0.x + d1x * t, y: a0.y + d1y * t },
  };
}

export function allCrossings(sticks: Stick[]): Crossing[] {
  const live = sticks.filter((s) => !s.taken);
  const out: Crossing[] = [];
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const c = segmentCrossing(live[i], live[j]);
      if (c) out.push(c);
    }
  }
  return out;
}

export interface StickCrossing {
  otherId: number;
  /** Position along this stick, -length/2 .. +length/2. */
  s: number;
  otherAbove: boolean;
  sinAngle: number;
  point: Pt;
}

export function crossingsFor(stick: Stick, sticks: Stick[]): StickCrossing[] {
  const out: StickCrossing[] = [];
  for (const other of sticks) {
    if (other.id === stick.id || other.taken) continue;
    const c = segmentCrossing(stick, other);
    if (c) {
      out.push({
        otherId: other.id,
        s: c.sA,
        otherAbove: other.z > stick.z,
        sinAngle: c.sinAngle,
        point: c.point,
      });
    }
  }
  return out;
}

/** Distance from a point to a stick's segment, plus position along the stick. */
export function distanceToStick(p: Pt, s: Stick): { dist: number; along: number } {
  const ux = Math.cos(s.angle);
  const uy = Math.sin(s.angle);
  const relx = p.x - s.cx;
  const rely = p.y - s.cy;
  const along = Math.max(-s.length / 2, Math.min(s.length / 2, relx * ux + rely * uy));
  const px = s.cx + ux * along;
  const py = s.cy + uy * along;
  return { dist: Math.hypot(p.x - px, p.y - py), along };
}

/**
 * Tapered stick outline in WORLD units (thick butt at p0, thin tip at p1):
 * butt width = STICK_WIDTHS[kind], tip width = 0.32 * that. The renderer
 * multiplies by the board scale exactly once. (v2 originally scaled the
 * perpendicular offset a second time, rendering sticks ~scale× too fat.)
 */
export function stickOutline(p0: Pt, p1: Pt, kind: StickKind, widthScale = 1): [Pt, Pt, Pt, Pt] {
  const w = STICK_WIDTHS[kind] * widthScale;
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const len = Math.hypot(dx, dy) || 1;
  const px = -dy / len;
  const py = dx / len;
  return [
    { x: p0.x + px * (w / 2), y: p0.y + py * (w / 2) },
    { x: p1.x + px * (w * 0.16), y: p1.y + py * (w * 0.16) },
    { x: p1.x - px * (w * 0.16), y: p1.y - py * (w * 0.16) },
    { x: p0.x - px * (w / 2), y: p0.y - py * (w / 2) },
  ];
}
