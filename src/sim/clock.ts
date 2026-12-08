/**
 * Shared animation clock.
 *
 * One requestAnimationFrame loop drives every animated edge, so all balls
 * move in lock-step. The clock runs in "animation time" τ (seconds) that
 * advances by real time × speed factor – changing the speed slider changes
 * the velocity smoothly without making balls jump.
 *
 * `riseTimes` stores, per signal key, the τ at which the signal turned 1 on
 * screen. Every edge leaving the same output reads the same rise time, which
 * makes balls start together and visibly split at branches.
 */
type Subscriber = (tau: number) => void;

let tau = 0;
let speed = 1;
let last = 0;
let raf = 0;
const subscribers = new Set<Subscriber>();

function frame(now: number): void {
  // Clamp huge gaps (background tab) so balls don't teleport.
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  tau += dt * speed;
  subscribers.forEach((fn) => fn(tau));
  raf = requestAnimationFrame(frame);
}

export const clock = {
  now: (): number => tau,
  setSpeed(s: number): void {
    speed = Math.max(0, s);
  },
  subscribe(fn: Subscriber): () => void {
    subscribers.add(fn);
    if (subscribers.size === 1) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
    return () => {
      subscribers.delete(fn);
      if (subscribers.size === 0) cancelAnimationFrame(raf);
    };
  },
};

/** τ at which each displayed signal last went 0 → 1. */
export const riseTimes = new Map<string, number>();
