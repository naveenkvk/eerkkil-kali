export type StickKind = 'small' | 'medium' | 'queen';

export interface Stick {
  id: number;
  kind: StickKind;
  /** Length in world units (board is 100x100). Ratios follow 4in / 6in / 10in. */
  length: number;
  points: number;
  cx: number;
  cy: number;
  /** Radians. Axis direction; +end is at angle, -end opposite. */
  angle: number;
  /** Layer order; higher lies on top. */
  z: number;
  taken: boolean;
}

/**
 * Extraction pose of the stick being maneuvered (v2): center, angle, and a
 * height per end. Heights are in abstract "lift units": a crossing is fully
 * cleared once the stick's height at that crossing reaches CLEAR_HEIGHT
 * (see extraction.ts). The rest pose of a stick in the pile has heights 0.
 */
export interface Pose {
  cx: number;
  cy: number;
  angle: number;
  /** Height of the -end. */
  hMinus: number;
  /** Height of the +end. */
  hPlus: number;
}

export interface Pile {
  level: number;
  seed: string;
  sticks: Stick[];
}

export const BOARD = 100;
export const LENGTHS: Record<StickKind, number> = {
  small: 30,
  medium: 45,
  queen: 72,
};
/** Rendered width per kind (world units). v1 values — do not change casually. */
export const STICK_WIDTHS: Record<StickKind, number> = {
  small: 1.15,
  medium: 1.62,
  queen: 1.85,
};
export const POINTS: Record<StickKind, number> = {
  small: 10,
  medium: 50,
  queen: 100,
};

export function restPose(s: Stick): Pose {
  return { cx: s.cx, cy: s.cy, angle: s.angle, hMinus: 0, hPlus: 0 };
}

/** Height of the stick at position s along its axis (-length/2 .. +length/2). */
export function heightAt(pose: Pose, length: number, s: number): number {
  const t = Math.max(0, Math.min(1, (s + length / 2) / length));
  return pose.hMinus + (pose.hPlus - pose.hMinus) * t;
}
