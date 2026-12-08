<img src="assets/icon.svg" width="64" height="64" alt="">

# Flux PLC

A web editor and simulator for PLC gate logic (FBD) with animated signal flow.
The logic behaves like a real controller (scan cycle) and can be exported to
Structured Text / SCL for TIA Portal – e.g. to drive a Factory I/O scene.

The UI is in English by default; Polish is available from the language switch in the top bar.

## Getting started

```bash
npm install
npm run dev        # http://localhost:5180 (also exposed on the LAN / Tailscale)
npm test           # engine + i18n tests (Vitest)
npm run build      # type check + production build
```

The dev server listens on all interfaces and accepts Tailscale MagicDNS hosts (`*.ts.net`),
so it can be opened from another machine on your tailnet: `http://<machine>.<tailnet>.ts.net:5180`.

## Project layout

| Directory       | Contents                                                                                       |
| --------------- | ---------------------------------------------------------------------------------------------- |
| `src/engine/`   | Pure TypeScript: diagram model, blocks, compiler (loops, evaluation order), scan cycle, truth table, ST export. No React. |
| `src/editor/`   | React Flow: block node (`PlcNode`), animated edge (`SignalEdge`), palette, properties panel, diagram store. |
| `src/sim/`      | Simulation loop (Start/Pause/Step/Reset, slow motion), shared animation clock, ball animation. |
| `src/ui/`       | Toolbar, bottom panel (tags, truth table, diagnostics), ST export dialog.                       |
| `src/i18n/`     | Typed EN/PL dictionaries and the `useT()` hook.                                                 |
| `src/examples/` | Example diagrams (start/stop, conveyor with sensor, box counter).                               |

## How the simulator works

1. **Read inputs** – button states are frozen for the whole cycle.
2. **Execute** – blocks run in topological order (left to right on ties).
3. **Write outputs** – lamps receive the result.

Feedback is only allowed through a memory block (SR/RS, TON/TOF, CTU, R_TRIG/F_TRIG); such a wire
reads the value from the previous cycle (marked with "↺"). A purely combinational loop is an error and
blocks the start. Unconnected inputs are 0. Timers use simulated time (sum of cycle times), so the
"Step" mode is deterministic.

The PLC starts in **STOP** – press ▶ Start before operating the input buttons.

## Keyboard shortcuts

| Shortcut                                | Action                      |
| --------------------------------------- | --------------------------- |
| `Ctrl+Z` / `⌘Z`                         | Undo                        |
| `Ctrl+Shift+Z` / `⌘⇧Z` / `Ctrl+Y`       | Redo                        |
| `Ctrl+C` / `⌘C`                         | Copy selected blocks        |
| `Ctrl+X` / `⌘X`                         | Cut selected blocks         |
| `Ctrl+V` / `⌘V`                         | Paste                       |
| `Ctrl+D` / `⌘D`                         | Duplicate selected blocks   |
| `Delete` / `Backspace`                  | Delete selected blocks/wires |

Undo keeps the last **5** steps (`HISTORY_LIMIT` in `src/editor/history.ts`). One drag, one Delete press
or typing into one field counts as a single step. Inside text fields the browser's own undo is used.

Copy takes the selected blocks plus the wires between them; pasted tags get a suffix (`Start_2`) so they stay
unique. Clips go through the system clipboard, so they can be pasted into another tab with Flux open.
Select several blocks with `Shift`+drag (box) or `Ctrl`/`⌘`+click.

## Animation

* 1 – green wire, balls flow from source to target; at a branch they start together and split.
* A ball enters the block; if the block output stays 0, it fades out in amber – you see where the signal got stuck.
* 0 – grey dashed wire.
* A block pulses briefly when its output changes.
* **Slow motion** – the result of each cycle is revealed layer by layer (layer = propagation depth).
  The next cycle starts only after all layers are shown, so very short button presses may be missed –
  just like a pulse shorter than the scan time on a real PLC.

## Export to TIA Portal

"Export ST" → dialect **TIA Portal (SCL)** produces a `.scl` file with a `FUNCTION_BLOCK`:
VAR_INPUT/VAR_OUTPUT named after the tags, `TON_TIME`/`TOF_TIME`/`CTU_INT` multi-instances, `R_TRIG`/`F_TRIG`.
SR/RS are written as equations (in TIA they are LAD/FBD boxes, and their names are swapped compared to IEC:
TIA "RS" = set-dominant). Import: *External source files → Add new external file → Generate blocks from source*,
then call the FB in OB1 with `%I`/`%Q` tags attached. The **IEC 61131-3** dialect produces standard ST (e.g. CODESYS).

## Adding a language

Copy `src/i18n/pl.ts`, translate the strings (the `Messages` type enforces identical keys) and register
the dictionary in `src/i18n/index.ts` (`DICTIONARIES` and `LANGUAGES`).
