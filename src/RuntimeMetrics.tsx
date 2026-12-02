import { useTelemetry } from './game/telemetry';
import { useGame } from './game/store';
import { useEchoAi } from './ai/controller';
import { PERFORMANCE_BUDGETS } from './game/graphics';
import { useText } from './i18n/react';

export default function RuntimeMetrics({ compact = false }: { compact?: boolean }) {
  const m = useTelemetry(s => s.metrics);
  const backend = useGame(s => s.backend), tier = useGame(s => s.tier), quality = useGame(s => s.quality);
  const status = useEchoAi(s => s.status), diagnostics = useEchoAi(s => s.diagnostics);
  const phase = useGame(s => s.phase);
  const level = useGame(s => s.performanceLevel);
  const last = [...diagnostics].reverse().find(d => d.origin === 'llm' && d.elapsedMs !== undefined);
  const dictionary = useText(), text = dictionary.tech.metrics, profiles = dictionary.world.quality;
  const numeric = (n: number | null, decimals = 0) => n === null ? text.unavailable : n.toLocaleString(text.numberLocale, { maximumFractionDigits: decimals });
  return <section className={compact ? 'runtime-metrics compact-metrics' : 'runtime-metrics'} aria-label={text.label} data-fps={m.fps ?? ''} data-draw-calls={m.drawCalls ?? ''} data-triangles={m.triangles ?? ''}>
    <div className="metrics-title"><span className="eyebrow">{text.title}</span>{compact && <button aria-label={text.close} onClick={() => useTelemetry.setState({ panel: false })}>×</button>}</div>
    {!compact && ['technical', 'paused', 'complete'].includes(phase) && <p className="fineprint">{text.stopped}</p>}
    <dl className="metrics-grid">
      <div><dt>{text.fps}</dt><dd>{numeric(m.fps, 1)}</dd></div><div><dt>{text.frame}</dt><dd>{numeric(m.frameMs, 1)}{m.frameMs !== null && ' ms'}</dd></div>
      <div><dt>{text.p95}</dt><dd>{numeric(m.p95, 1)}{m.p95 !== null && ' ms'}</dd></div><div><dt>{text.dpr}</dt><dd>{numeric(m.dpr, 2)}</dd></div>
      <div><dt>{text.peak}</dt><dd>{numeric(m.maxFrameMs, 1)}{m.maxFrameMs !== null && ' ms'}</dd></div><div><dt>{text.slow}</dt><dd>{numeric(m.slowFrames)}</dd></div>
      <div><dt>{text.drawCalls}</dt><dd>{numeric(m.drawCalls)}</dd></div><div><dt>{text.triangles}</dt><dd>{numeric(m.triangles)}</dd></div>
      <div><dt>{text.renderer}</dt><dd>{backend || dictionary.ui.app.initialising}</dd></div><div><dt>{text.profile}</dt><dd>{quality === 'auto' ? 'Auto / ' : ''}{profiles[tier]}</dd></div>
      <div><dt>{text.ai}</dt><dd>{text.status[status]}</dd></div><div><dt>{text.inference}</dt><dd>{last ? `${(last.elapsedMs! / 1000).toFixed(2)} s` : text.noSample}</dd></div>
      {!compact && <><div><dt>{text.cpu}</dt><dd>{numeric(m.cpuFrameMs, 1)}{m.cpuFrameMs !== null && ' ms'}</dd></div><div><dt>{text.limit}</dt><dd>{m.fpsLimit === null ? text.noSample : m.fpsLimit === 0 ? text.display : `${m.fpsLimit} FPS`}</dd></div><div><dt>{text.geometries}</dt><dd>{numeric(m.geometries)} / {numeric(m.textures)}</dd></div><div><dt>{text.heap}</dt><dd>{m.jsHeapBytes === null ? text.apiUnavailable : `${(m.jsHeapBytes / 1048576).toFixed(1)} MiB`}</dd></div><div><dt>{text.headroom}</dt><dd>{m.jsHeapBytes === null || m.jsHeapLimitBytes === null ? text.apiUnavailable : `${(Math.max(0, m.jsHeapLimitBytes - m.jsHeapBytes) / 1048576).toFixed(1)} MiB`}</dd></div><div><dt>{text.ram}</dt><dd>{m.deviceMemoryGB === null ? text.apiUnavailable : `${m.deviceMemoryGB} GB`}</dd></div><div><dt>{text.resources}</dt><dd>{m.rendererBytes === null ? text.apiUnavailable : `${(m.rendererBytes / 1048576).toFixed(1)} MiB`}</dd></div><div><dt>{text.ready}</dt><dd>{m.readyMs === null ? text.noSample : `${(m.readyMs / 1000).toFixed(2)} s`}</dd></div><div><dt>{text.shadows}</dt><dd>{tier === 'laptop' ? `${PERFORMANCE_BUDGETS[level].shadowHz} Hz` : tier === 'low' ? text.noShadows : text.everyFrame}</dd></div></>}
    </dl>
    {!compact && <p className="fineprint">{text.note(m.sampledAt === 0 ? text.pending : text.sinceNavigation((m.sampledAt / 1000).toFixed(1)))}</p>}
  </section>;
}
