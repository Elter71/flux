/**
 * Simulation store + scan loop.
 *
 * Two layers of state:
 *  - `runtime`  – the real PLC state after the last scan (engine output),
 *  - `display`  – what the canvas currently shows. In normal mode it equals
 *                 runtime.signals; in slow motion it catches up layer by layer
 *                 so the user can watch the propagation order.
 */
import { create } from 'zustand';
import { compile, createRuntime, getPorts, scan, signalKey } from '../engine';
import type { CompiledProgram, InputImage, RuntimeState } from '../engine';
import { structureKey, useDiagramStore } from '../editor/store';
import { clock, riseTimes } from './clock';

export type SimStatus = 'stop' | 'run' | 'pause';

export const CYCLE_MIN = 10;
export const CYCLE_MAX = 1000;
/** Base delay between layers in slow motion (divided by the animation speed). */
const LAYER_DELAY_MS = 700;

interface SimStore {
  program: CompiledProgram;
  runtime: RuntimeState;
  /** Physical state of the inputs (buttons / switches), by INPUT block id. */
  inputs: InputImage;
  status: SimStatus;
  cycleMs: number;
  animSpeed: number;
  slowMotion: boolean;
  display: Record<string, boolean>;
  /** Layer currently being revealed in slow motion, or null. */
  revealLayer: number | null;

  start: () => void;
  pause: () => void;
  step: () => void;
  reset: () => void;
  setInput: (id: string, value: boolean) => void;
  setCycleMs: (ms: number) => void;
  setAnimSpeed: (s: number) => void;
  setSlowMotion: (on: boolean) => void;
}

const compileCurrent = (): CompiledProgram => compile(useDiagramStore.getState().diagram());
const initialProgram = compileCurrent();
const initialRuntime = createRuntime(initialProgram);

export const useSimStore = create<SimStore>((set, get) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Incremented on reset/pause to cancel pending slow-motion reveals. */
  let generation = 0;

  /** Replace displayed signals, recording 0→1 transitions for the ball animation. */
  const applyDisplay = (next: Record<string, boolean>) => {
    const prev = get().display;
    const now = clock.now();
    for (const [k, v] of Object.entries(next)) {
      if (v && !prev[k]) riseTimes.set(k, now);
    }
    set({ display: next });
  };

  /** Slow motion: copy the new signals to the display one topological layer at a time. */
  const reveal = (target: Record<string, boolean>, done: () => void) => {
    const { program } = get();
    const gen = generation;
    const byLayer: string[][] = Array.from({ length: program.maxLayer + 1 }, () => []);
    for (const [id, layer] of program.layers) {
      const b = program.blocks.get(id)!;
      const ports = getPorts(b).outputs.map((p) => p.id);
      if (b.type === 'OUTPUT') ports.push('Q');
      byLayer[layer]!.push(...ports.map((p) => signalKey(id, p)));
    }
    let layer = 0;
    const stepLayer = () => {
      if (gen !== generation) return;
      // Skip layers where nothing changes – only real propagation takes time.
      let changed = false;
      while (layer <= program.maxLayer && !changed) {
        const display = { ...get().display };
        for (const k of byLayer[layer]!) {
          if (display[k] !== target[k]) changed = true;
          display[k] = target[k] ?? false;
        }
        applyDisplay(display);
        if (changed) set({ revealLayer: layer });
        layer++;
      }
      if (layer > program.maxLayer) {
        // Let the last layer be visible for one delay before finishing.
        timer = setTimeout(() => {
          if (gen !== generation) return;
          set({ revealLayer: null });
          done();
        }, changed ? LAYER_DELAY_MS / get().animSpeed : 0);
        return;
      }
      timer = setTimeout(stepLayer, LAYER_DELAY_MS / get().animSpeed);
    };
    stepLayer();
  };

  /** One PLC scan + display update. Calls `done` when the display has caught up. */
  const doScan = (done: () => void) => {
    const { program, runtime, inputs, cycleMs, slowMotion } = get();
    if (!program.ok) {
      set({ status: 'pause' });
      return;
    }
    const next = scan(program, runtime, inputs, cycleMs);
    set({ runtime: next });
    if (slowMotion) reveal(next.signals, done);
    else {
      applyDisplay(next.signals);
      done();
    }
  };

  const loop = () => {
    if (get().status !== 'run') return;
    doScan(() => {
      if (get().status === 'run') timer = setTimeout(loop, get().cycleMs);
    });
  };

  const stopTimers = () => {
    clearTimeout(timer);
    generation++;
  };

  return {
    program: initialProgram,
    runtime: initialRuntime,
    inputs: {},
    status: 'stop',
    cycleMs: 100,
    animSpeed: 1,
    slowMotion: false,
    display: { ...initialRuntime.signals },
    revealLayer: null,

    start: () => {
      if (get().status === 'run' || !get().program.ok) return;
      stopTimers();
      // If a slow-motion reveal was interrupted, jump the display to the real state.
      applyDisplay(get().runtime.signals);
      set({ status: 'run', revealLayer: null });
      loop();
    },
    pause: () => {
      if (get().status !== 'run') return;
      stopTimers();
      applyDisplay(get().runtime.signals);
      set({ status: 'pause', revealLayer: null });
    },
    step: () => {
      stopTimers();
      applyDisplay(get().runtime.signals);
      set({ status: 'pause', revealLayer: null });
      doScan(() => undefined);
    },
    reset: () => {
      stopTimers();
      riseTimes.clear();
      const runtime = createRuntime(get().program);
      set({ status: 'stop', runtime, display: { ...runtime.signals }, revealLayer: null });
    },
    setInput: (id, value) => set({ inputs: { ...get().inputs, [id]: value } }),
    setCycleMs: (ms) => set({ cycleMs: Math.min(CYCLE_MAX, Math.max(CYCLE_MIN, Math.round(ms))) }),
    setAnimSpeed: (s) => {
      clock.setSpeed(s);
      set({ animSpeed: s });
    },
    setSlowMotion: (on) => set({ slowMotion: on }),
  };
});

// ---- recompile when the diagram structure changes -----------------------------------
let lastKey = structureKey(useDiagramStore.getState().nodes, useDiagramStore.getState().edges);
useDiagramStore.subscribe((s) => {
  const key = structureKey(s.nodes, s.edges);
  if (key === lastKey) return;
  lastKey = key;
  const program = compileCurrent();
  const sim = useSimStore.getState();
  // Keep the runtime (memory of existing blocks survives edits, like online changes in a PLC).
  useSimStore.setState({ program });
  if (!program.ok && sim.status === 'run') sim.pause();
});
