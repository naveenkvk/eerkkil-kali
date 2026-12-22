import { describe, expect, it } from 'vitest';
import {
  clampView,
  defaultView,
  MAX_ZOOM,
  panBy,
  screenToWorld,
  TILTED_TILT_Y,
  worldToScreen,
  zoomAt,
  type ViewState,
} from '../src/game/view';

const VIEWS: ViewState[] = [
  defaultView(),
  defaultView(TILTED_TILT_Y),
  { zoom: 2, cx: 35, cy: 60, tiltY: 1 },
  { zoom: 3, cx: 70, cy: 30, tiltY: TILTED_TILT_Y },
  { zoom: 1.5, cx: 50, cy: 50, tiltY: 0.85 },
];
const POINTS = [
  { x: 0, y: 0 },
  { x: 50, y: 50 },
  { x: 100, y: 100 },
  { x: 23.4, y: 78.9 },
  { x: 91, y: 7 },
];

describe('view transform (zoom / pan / tilt)', () => {
  it('default view is the identity — v1 proportions unchanged', () => {
    for (const p of POINTS) {
      expect(worldToScreen(defaultView(), p)).toEqual(p);
      expect(screenToWorld(defaultView(), p)).toEqual(p);
    }
  });

  it('screen->world->screen round-trips at zoom/pan/tilt combos', () => {
    for (const view of VIEWS) {
      for (const p of POINTS) {
        const back = worldToScreen(view, screenToWorld(view, p));
        expect(back.x).toBeCloseTo(p.x, 9);
        expect(back.y).toBeCloseTo(p.y, 9);
        const backW = screenToWorld(view, worldToScreen(view, p));
        expect(backW.x).toBeCloseTo(p.x, 9);
        expect(backW.y).toBeCloseTo(p.y, 9);
      }
    }
  });

  it('zoomAt keeps the anchored world point under the cursor', () => {
    for (const view of VIEWS) {
      const cursor = { x: 30, y: 65 };
      const before = screenToWorld(view, cursor);
      const zoomed = zoomAt(view, cursor, 1.6);
      if (zoomed.zoom > view.zoom) {
        const after = screenToWorld(zoomed, cursor);
        // Exact unless pan clamping kicked in at a board edge.
        const visW = 100 / zoomed.zoom;
        const visH = 100 / (zoomed.zoom * zoomed.tiltY);
        if (visW < 100 && zoomed.cx > visW / 2 && zoomed.cx < 100 - visW / 2) {
          expect(after.x).toBeCloseTo(before.x, 9);
        }
        if (visH < 100 && zoomed.cy > visH / 2 && zoomed.cy < 100 - visH / 2) {
          expect(after.y).toBeCloseTo(before.y, 9);
        }
      }
    }
  });

  it('zoom clamps to 1x..3x and pan cannot lose the board', () => {
    expect(zoomAt(defaultView(), { x: 50, y: 50 }, 100).zoom).toBe(MAX_ZOOM);
    expect(zoomAt({ zoom: 2, cx: 50, cy: 50, tiltY: 1 }, { x: 50, y: 50 }, 0.01).zoom).toBe(1);
    const panned = panBy({ zoom: 2, cx: 50, cy: 50, tiltY: 1 }, 500, 500);
    expect(panned.cx).toBe(25); // visible width 50 -> center min 25
    expect(panned.cy).toBe(25);
    const panned2 = panBy({ zoom: 2, cx: 50, cy: 50, tiltY: 1 }, -500, -500);
    expect(panned2.cx).toBe(75);
    expect(panned2.cy).toBe(75);
    // Tilted at 1x: whole board height visible, center pinned.
    expect(clampView({ zoom: 1, cx: 10, cy: 10, tiltY: TILTED_TILT_Y })).toEqual({
      zoom: 1,
      cx: 50,
      cy: 50,
      tiltY: TILTED_TILT_Y,
    });
  });

  it('pan follows the finger: board content moves with the drag', () => {
    const view: ViewState = { zoom: 2, cx: 50, cy: 50, tiltY: 1 };
    const world = { x: 40, y: 40 };
    const before = worldToScreen(view, world);
    const after = worldToScreen(panBy(view, 10, -6), world);
    expect(after.x - before.x).toBeCloseTo(10, 9);
    expect(after.y - before.y).toBeCloseTo(-6, 9);
  });
});
