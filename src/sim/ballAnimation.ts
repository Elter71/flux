/**
 * Ball ("signal packet") animation along an SVG path.
 *
 * Balls are emitted from the source every SPACING px of travel, starting at
 * the moment the source signal turned 1 (shared `riseTimes`), and move with
 * constant speed in animation time. Positions are a pure function of τ, so
 * every edge leaving the same output stays perfectly in sync → at a branch
 * the ball visibly splits into all directions.
 *
 * When a ball reaches the end of the wire it "enters" the target block:
 *  - target output = 1  → the ball shrinks into the block (signal passes),
 *  - target output = 0  → the ball flares up amber and fades out
 *                         (signal blocked here).
 *
 * The DOM is updated imperatively from the shared rAF clock – no React
 * re-render per frame.
 */
import { clock, riseTimes } from './clock';

/** Ball speed in px per second of animation time. */
export const BALL_SPEED = 150;
/** Distance between consecutive balls in px. */
export const BALL_SPACING = 70;
/** Travel distance (px) of the enter/fade effect after reaching the block. */
export const FADE_DISTANCE = 30;
export const BALL_RADIUS = 4;
/** Max number of simultaneously visible balls per edge. */
export const BALL_POOL = 24;

const COLOR_ON = '#4ade80';
const COLOR_BLOCKED = '#f59e0b';

export interface BallAnimationTarget {
  path: SVGPathElement;
  circles: SVGCircleElement[];
  /** Signal key of the wire source (for its rise time). */
  sourceKey: string;
  /** Does the signal make it through the target block? Read every frame. */
  passes: () => boolean;
}

/** Start animating; returns a cleanup function. */
export function animateBalls(target: BallAnimationTarget): () => void {
  let length = target.path.getTotalLength();
  let lastD = target.path.getAttribute('d');

  return clock.subscribe((tau) => {
    const { path, circles } = target;
    // Re-measure only when the path geometry changed (node dragged).
    const d = path.getAttribute('d');
    if (d !== lastD) {
      lastD = d;
      length = path.getTotalLength();
    }
    const t0 = riseTimes.get(target.sourceKey) ?? tau;
    const elapsed = Math.max(0, tau - t0);
    const period = BALL_SPACING / BALL_SPEED;
    const passes = target.passes();
    const end = path.getPointAtLength(length);

    let i = 0;
    // Newest ball first (k = kMax), older balls are further along the wire.
    for (let k = Math.floor(elapsed / period); k >= 0 && i < circles.length; k--) {
      const dist = BALL_SPEED * (elapsed - k * period);
      if (dist > length + FADE_DISTANCE) break;
      const c = circles[i++]!;
      if (dist <= length) {
        const p = path.getPointAtLength(dist);
        setCircle(c, p.x, p.y, BALL_RADIUS, 1, COLOR_ON);
      } else {
        const f = (dist - length) / FADE_DISTANCE; // 0 → 1
        if (passes) setCircle(c, end.x, end.y, BALL_RADIUS * (1 - f), 1, COLOR_ON);
        else setCircle(c, end.x, end.y, BALL_RADIUS * (1 + 1.8 * f), 1 - f, COLOR_BLOCKED);
      }
    }
    for (; i < circles.length; i++) circles[i]!.setAttribute('opacity', '0');
  });
}

function setCircle(c: SVGCircleElement, x: number, y: number, r: number, opacity: number, fill: string): void {
  c.setAttribute('cx', x.toFixed(1));
  c.setAttribute('cy', y.toFixed(1));
  c.setAttribute('r', Math.max(0, r).toFixed(2));
  c.setAttribute('opacity', opacity.toFixed(2));
  c.setAttribute('fill', fill);
}
