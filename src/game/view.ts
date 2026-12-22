import type { Pt } from './geometry';

/**
 * Board view transform (zoom / pan / tilt). Pure view math: the game model
 * always lives in 100x100 world units; screen coordinates here are also
 * normalized to 0..100 across the square canvas, so the default view
 * (zoom 1, center 50/50, tiltY 1) is the identity — v1 stick proportions
 * at the default view are unchanged.
 *
 * screen.x = 50 + (world.x - cx) * zoom
 * screen.y = 50 + (world.y - cy) * zoom * tiltY
 */
export interface ViewState {
  zoom: number;
  /** World point shown at the center of the canvas. */
  cx: number;
  cy: number;
  /** Y foreshortening: 1 = top view, <1 = tilted camera elevation. */
  tiltY: number;
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 3;
export const TOP_TILT_Y = 1;
export const TILTED_TILT_Y = 0.72;

export function defaultView(tiltY: number = TOP_TILT_Y): ViewState {
  return { zoom: 1, cx: 50, cy: 50, tiltY };
}

export function clampView(view: ViewState): ViewState {
  const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, view.zoom));
  const tiltY = Math.max(0.5, Math.min(1, view.tiltY));
  // Visible world extent; clamp the center so the board edge never
  // scrolls past the canvas edge (the board can't be lost).
  const visW = 100 / zoom;
  const visH = 100 / (zoom * tiltY);
  const cx =
    visW >= 100 ? 50 : Math.max(visW / 2, Math.min(100 - visW / 2, view.cx));
  const cy =
    visH >= 100 ? 50 : Math.max(visH / 2, Math.min(100 - visH / 2, view.cy));
  return { zoom, cx, cy, tiltY };
}

export function worldToScreen(view: ViewState, p: Pt): Pt {
  return {
    x: 50 + (p.x - view.cx) * view.zoom,
    y: 50 + (p.y - view.cy) * view.zoom * view.tiltY,
  };
}

export function screenToWorld(view: ViewState, p: Pt): Pt {
  return {
    x: view.cx + (p.x - 50) / view.zoom,
    y: view.cy + (p.y - 50) / (view.zoom * view.tiltY),
  };
}

/** Zoom by `factor`, keeping the world point under `screenPt` anchored. */
export function zoomAt(view: ViewState, screenPt: Pt, factor: number): ViewState {
  const anchor = screenToWorld(view, screenPt);
  const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, view.zoom * factor));
  const next: ViewState = {
    zoom,
    tiltY: view.tiltY,
    cx: anchor.x - (screenPt.x - 50) / zoom,
    cy: anchor.y - (screenPt.y - 50) / (zoom * view.tiltY),
  };
  return clampView(next);
}

/** Pan so the board follows a screen-space drag delta (normalized units). */
export function panBy(view: ViewState, dxScreen: number, dyScreen: number): ViewState {
  return clampView({
    ...view,
    cx: view.cx - dxScreen / view.zoom,
    cy: view.cy - dyScreen / (view.zoom * view.tiltY),
  });
}
