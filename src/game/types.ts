export type StickKind = 'small' | 'medium' | 'queen' | 'base';
export type Mode = 'classic' | 'childhood';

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

export interface Pile {
  mode: Mode;
  seed: string;
  sticks: Stick[];
}

export const BOARD = 100;
export const LENGTHS: Record<StickKind, number> = {
  small: 30,
  medium: 45,
  queen: 72,
  base: 64,
};
export const POINTS: Record<StickKind, number> = {
  small: 10,
  medium: 50,
  queen: 100,
  base: 0,
};
