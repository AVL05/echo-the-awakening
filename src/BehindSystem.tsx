import { useEffect, useRef, useState } from 'react';
import Modal from './Modal';
import { closeTechnical } from './game/actions';
import { useGame } from './game/store';
import { beginTrace, traceStep, useTelemetry } from './game/telemetry';
import { applyAction, type Action } from './ai/actions';
import RuntimeMetrics from './RuntimeMetrics';
import { compactMemory } from './game/story';
import { useCapabilities } from './ai/capabilities';
import { CONTEXT_TOKENS, MAX_HISTORY_TURNS, MAX_INPUT_CHARS, MAX_OUTPUT_TOKENS, MODEL_ID } from './ai/model';
import { AUTHOR } from './project';
import { t } from './i18n';
import { useText } from './i18n/react';

const NODES = [
  { id: 'player', module: 'Player.tsx · actions.ts' },
  { id: 'render', module: 'World.tsx · Metrics.tsx · graphics.ts' },
  { id: 'worker', module: 'controller.ts · protocol.ts' },
  { id: 'model', module: 'echo.worker.ts · model.ts' },
  { id: 'actions', module: 'ai/actions.ts · PLAN_SCHEMA' },
  { id: 'rules', module: 'progress.ts · story.ts · applyAction' },
  { id: 'state', module: 'store.ts · scene/' },
  { id: 'save', module: 'persistence.ts · restoreSave' },
] as const;

function EventViewer({ withoutGame }: { withoutGame: boolean }) {
  const traces = useTelemetry(s => s.traces);
  const { stages, events: text } = useText().tech;
  const [selected, setSelected] = useState<number | null>(null);
  const [cursor, setCursor] = useState(999), [playing, setPlaying] = useState(false);
  const trace = traces.find(t => t.id === selected) ?? traces.at(-1);
  useEffect(() => {
    if (!playing || !trace) return;
    if (cursor >= trace.steps.length - 1) { setPlaying(false); return; }
    const timer = setTimeout(() => setCursor(c => c + 1), 650);
    return () => clearTimeout(timer);
  }, [playing, cursor, trace]);
  const index = Math.min(cursor, (trace?.steps.length ?? 1) - 1);
  const query = () => {
    const id = beginTrace(t().tech.events.queryInput, 'deterministic');
    const action: Action = { name: 'query_status', target: 'facility', source: 'none', destination: 'none' };
    traceStep(id, 'interpreted', t().tech.events.queryInterpreted, { action });
    const result = applyAction(action, useGame.getState().progress);
    traceStep(id, result.ok ? 'validated' : 'rejected', result.text);
    if (result.ok) traceStep(id, 'executed', t().tech.events.queryExecuted);
    setSelected(id); setCursor(999); setPlaying(false);
  };
  return <div className="event-viewer"><div className="event-toolbar"><label>{text.operation}<select aria-label={text.operation} value={trace?.id ?? ''} onChange={e => { setSelected(Number(e.target.value)); setCursor(999); setPlaying(false); }}><option value="" disabled>{text.none}</option>{traces.map(t => <option key={t.id} value={t.id}>#{t.id} · {t.input.slice(0, 65)}</option>)}</select></label><button className="primary-button" onClick={query}>{text.query}</button></div>
    <p className="fineprint">{text.note} {withoutGame ? text.needsComputer : text.useTerminal}</p>
    {trace ? <><p className="event-input"><span>{text.input} / {trace.origin === 'llm' ? text.llm : trace.origin === 'physical' ? text.physical : text.deterministic}</span>{trace.input}</p><ol className="event-stages">{trace.steps.map((step, i) => <li key={i}><button className={i === index ? 'selected' : i < index ? 'passed' : ''} aria-current={i === index ? 'step' : undefined} onClick={() => { setCursor(i); setPlaying(false); }}><small>{i + 1} / +{step.ms.toFixed(1)} ms</small>{stages[step.stage]}</button></li>)}</ol><article className="event-detail" aria-live="polite"><span className="eyebrow">{stages[trace.steps[index].stage]}</span><p>{trace.steps[index].detail}</p>{trace.action && index > 0 && <pre>{JSON.stringify(trace.action, null, 2)}</pre>}{trace.changes && index >= trace.steps.findIndex(s => s.stage === 'executed') && <><h3>{text.changes}</h3><pre>{Object.keys(trace.changes).length ? JSON.stringify(trace.changes, null, 2) : text.noChanges}</pre></>}</article><div className="event-playback"><button onClick={() => { setCursor(0); setPlaying(true); }}>{text.replay}</button><button disabled={!playing} onClick={() => setPlaying(false)}>{text.pause}</button><label>{text.step} <input type="range" min={0} max={trace.steps.length - 1} value={index} onChange={e => { setCursor(Number(e.target.value)); setPlaying(false); }} /></label></div></> : <div className="event-empty">{text.empty}</div>}
  </div>;
}

export default function BehindSystem({ withoutGame = false }: { withoutGame?: boolean }) {
  const [tab, setTab] = useState(0), [node, setNode] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const caps = useCapabilities();
  const panel = useTelemetry(s => s.panel);
  const backend = useGame(s => s.backend);
  const dictionary = useText(), text = dictionary.tech, labels = text.tabs, { privacy, decisions } = text;
  const returnTo = useGame.getState().technicalReturn;
  return <Modal label="Behind the System" className="behind-dialog" onEscape={closeTechnical}>
    <div className="behind-heading"><div><span className="eyebrow">{text.eyebrow}</span><h2>Behind the System</h2><p>{text.tagline}</p></div><button aria-label={text.closeLabel} className="behind-close" onClick={closeTechnical}>×</button></div>
    <div role="tablist" aria-label={text.tablist} className="system-tabs">{labels.map((label, i) => <button key={i} ref={el => { tabs.current[i] = el; }} role="tab" id={`system-tab-${i}`} aria-selected={tab === i} aria-controls={`system-panel-${i}`} tabIndex={tab === i ? 0 : -1} onClick={() => setTab(i)} onKeyDown={e => { const next = e.key === 'ArrowRight' ? (i + 1) % labels.length : e.key === 'ArrowLeft' ? (i + labels.length - 1) % labels.length : e.key === 'Home' ? 0 : e.key === 'End' ? labels.length - 1 : null; if (next !== null) { e.preventDefault(); setTab(next); tabs.current[next]?.focus(); } }}>{label}</button>)}</div>
    <section role="tabpanel" id={`system-panel-${tab}`} aria-labelledby={`system-tab-${tab}`} className="system-panel">
      {tab === 0 && <><div className="architecture-caption"><span className="status-dot cyan" /><span>{text.architecture} / {withoutGame ? text.noRenderer : backend || dictionary.ui.app.initialising}</span><span>{text.selectComponent}</span></div><div className="architecture-map"><svg className="architecture-wiring" viewBox="0 0 1000 330" preserveAspectRatio="none" aria-hidden="true"><defs><marker id="system-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" /></marker></defs><path className={[2, 3, 4].includes(node) ? 'selected' : ''} d="M125 45H875V165" /><path className={[0, 5].includes(node) ? 'selected' : ''} d="M125 45V165H875" /><path className={[5, 6].includes(node) ? 'selected' : ''} d="M875 165V230H375V285" /><path className={[1, 6].includes(node) ? 'selected' : ''} d="M375 285H125" /><path className={[6, 7].includes(node) ? 'selected' : ''} d="M375 285H625" /><text x="280" y="153">{text.wiring}</text></svg>{NODES.map((n, i) => <button key={n.id} className={`architecture-node node-${n.id} ${node === i ? 'selected' : ''}`} aria-pressed={node === i} onClick={() => setNode(i)}><small>{String(i + 1).padStart(2, '0')}</small><strong>{text.nodes[n.id].title}</strong><span>{text.layers[i < 2 ? 0 : i < 5 ? 1 : 2]}</span></button>)}</div><article className="architecture-detail"><span className="eyebrow">{text.component(node + 1)}</span><h3>{text.nodes[NODES[node].id].title}</h3><p>{text.nodes[NODES[node].id].detail}</p><code>{NODES[node].module}</code></article><details className="system-memory"><summary>{text.memory}</summary><pre className="memory-preview">{compactMemory(useGame.getState().progress)}</pre></details><p className="fineprint">{text.flow}</p></>}
      {tab === 1 && <EventViewer withoutGame={withoutGame} />}
      {tab === 2 && withoutGame && <p className="event-empty">{text.noMetrics}</p>}
      {tab === 2 && !withoutGame && <><RuntimeMetrics /><p className="fineprint">{text.requirements}: {text.capabilityStatus[caps.status]}. {caps.reason}</p><button className="text-button" onClick={() => useTelemetry.setState(s => ({ panel: !s.panel }))}>{panel ? text.hideMetrics : text.showMetrics}</button></>}
      {tab === 3 && <div className="system-privacy"><h3>{privacy.title}</h3><p>{privacy.storage}</p><p>{privacy.model(MODEL_ID)}</p><p>{privacy.offline}</p><a href="/THIRD_PARTY_NOTICES.txt" target="_blank" rel="noreferrer">{privacy.notices}</a><a href="/licenses.json" target="_blank" rel="noreferrer">{privacy.inventory}</a><a href="/QWEN-LICENSE.txt" target="_blank" rel="noreferrer">{privacy.modelLicense}</a></div>}
      {tab === 4 && <div className="engineering-decisions"><p className="decision-intro">{decisions.intro}</p>{([
        ['authority', decisions.authority.text, 'ai/actions.ts · controller.ts · story.ts'],
        ['budget', decisions.budget.text(CONTEXT_TOKENS, MAX_OUTPUT_TOKENS, MAX_INPUT_CHARS, MAX_HISTORY_TURNS), 'World.tsx · echo.worker.ts · model.ts'],
        ['scene', decisions.scene.text, 'Industrial.tsx · StoryRooms.tsx · Metrics.tsx'],
        ['continuity', decisions.continuity.text, 'persistence.ts · progress.ts · story.ts'],
      ] as const).map(([id, body, module], i) => <article key={id}><span>0{i + 1} / {decisions[id].eyebrow}</span><div><h3>{decisions[id].title}</h3><p>{body}</p><code>{module}</code></div></article>)}<details><summary>{decisions.compatibility}</summary><p>{decisions.compatibilityText}</p><a href="https://github.com/pmndrs/react-three-fiber/issues/3741" target="_blank" rel="noreferrer">{decisions.tracking}</a></details></div>}
    </section><footer className="system-author"><div><span className="eyebrow">{text.author.eyebrow}</span><strong>{AUTHOR.name}</strong><p>{text.author.text}</p></div><nav aria-label={text.author.links}><a href={AUTHOR.website} target="_blank" rel="noreferrer">Portfolio ↗</a><a href={AUTHOR.github} target="_blank" rel="noreferrer">GitHub ↗</a></nav></footer><button className="text-button behind-return" onClick={closeTechnical}>{text.returnTo[withoutGame ? 'intro' : returnTo]}</button>
  </Modal>;
}
