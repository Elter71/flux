/**
 * Custom React Flow edge that visualises the signal on a wire:
 *  - 0: grey dashed line, no balls,
 *  - 1: green solid line with balls flowing source → target,
 *  - wire in a combinational loop: red,
 *  - feedback wire through a memory block: small "↺" marker in the middle.
 */
import { BaseEdge, EdgeLabelRenderer, getBezierPath, type EdgeProps } from '@xyflow/react';
import { memo, useEffect, useRef } from 'react';
import { primaryOutput } from '../engine';
import { useT } from '../i18n';
import { animateBalls, BALL_POOL } from '../sim/ballAnimation';
import { useConnectionError, useDisplaySignal, useIsFeedback } from '../sim/hooks';
import { useSimStore } from '../sim/store';
import type { SignalEdge as SignalEdgeType } from './store';

function SignalEdgeComponent(props: EdgeProps<SignalEdgeType>) {
  const { id, source, target, sourceHandleId, selected } = props;
  const t = useT();
  const sourcePort = sourceHandleId ?? 'Q';
  const [path, labelX, labelY] = getBezierPath(props);

  const active = useDisplaySignal(source, sourcePort);
  const isError = useConnectionError(id);
  const isFeedback = useIsFeedback(id);

  // Does the signal pass through the target block? Use the real PLC value so
  // the "blocked" fade is correct even while slow motion is still revealing.
  const targetType = useSimStore((s) => s.program.blocks.get(target)?.type);
  const passes = useSimStore((s) => (targetType ? (s.runtime.signals[`${target}:${primaryOutput(targetType)}`] ?? false) : false));
  const passesRef = useRef(passes);
  passesRef.current = passes;

  const pathRef = useRef<SVGPathElement>(null);
  const groupRef = useRef<SVGGElement>(null);

  useEffect(() => {
    if (!active || !pathRef.current || !groupRef.current) return;
    const circles = Array.from(groupRef.current.querySelectorAll('circle'));
    return animateBalls({ path: pathRef.current, circles, sourceKey: `${source}:${sourcePort}`, passes: () => passesRef.current });
  }, [active, source, sourcePort]);

  const stroke = isError ? '#ef4444' : active ? '#22c55e' : '#64748b';
  const style = {
    stroke,
    strokeWidth: isError ? 3 : active ? 2.5 : 1.6,
    strokeDasharray: active || isError ? undefined : '5 5',
    opacity: selected ? 1 : active ? 0.95 : 0.75,
    filter: selected ? 'drop-shadow(0 0 4px #93c5fd)' : undefined,
  };

  return (
    <>
      <BaseEdge id={id} path={path} style={style} interactionWidth={16} />
      {/* Invisible copy used for path measurements (getPointAtLength). */}
      <path ref={pathRef} d={path} fill="none" stroke="none" />
      {active && (
        <g ref={groupRef} className="signal-balls" pointerEvents="none">
          {Array.from({ length: BALL_POOL }, (_, i) => (
            <circle key={i} r={0} opacity={0} />
          ))}
        </g>
      )}
      {isFeedback && (
        <EdgeLabelRenderer>
          <div
            className="nodrag nopan pointer-events-none absolute rounded bg-slate-800/90 px-1 text-[10px] text-violet-300 ring-1 ring-violet-500/40"
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
            title={t('edge.feedbackTitle')}
          >
            {t('edge.feedback')}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

export const SignalEdge = memo(SignalEdgeComponent);
