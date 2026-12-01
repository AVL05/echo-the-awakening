import { lazy, Suspense, useEffect, useRef, useState, type PointerEvent } from 'react';
import { adjustRegulator, interact, resume, openPanel, targetLabel, openTechnical, closeTechnical } from './game/actions';
import { chime, pauseAudio, setMuted, setReactorAudio, wakeAudio } from './game/audio';
import { echoCommands } from './game/commands';
import { objective, type Command } from './game/progress';
import { useGame, type Quality } from './game/store';
import { controls } from './game/input';
import AiTerminal from './ai/AiTerminal';
import Modal from './Modal';
import RuntimeMetrics from './RuntimeMetrics';
import { LoadBoundary, LoadingStatus } from './Boot';
import { beginTrace, stateChanges, traceStep, useTelemetry } from './game/telemetry';
import { Ending, NarrativePanels, StoryTerminal } from './StoryPanels';
import { LOCALES, LOCALE_NAMES, setLocaleChoice, t, type LocaleChoice } from './i18n';
import { useLocale, useLocaleChoice, useText } from './i18n/react';
import EscapePanels from './EscapePanels';
import NarrativeEvents from './NarrativeEvents';
import { inventory, solvedPuzzles } from './game/escape';

const World = lazy(() => import('./scene/World'));
const BehindSystem = lazy(() => import('./BehindSystem'));

function Icon({ name }: { name: 'sound' | 'mute' | 'settings' | 'arrow' | 'pause' }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
    {name === 'arrow' ? <path d="M4 12h15m-6-6 6 6-6 6" /> : name === 'pause' ? <path d="M9 5v14m6-14v14" /> : name === 'settings' ? <><path d="M4 6h16M4 12h16M4 18h16" /><path d="M8 3v6m8 0v6m-7 0v6" /></> : <><path d="m11 5-6 4H2v6h3l6 4V5Z" />{name === 'sound' ? <><path d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" /></> : <path d="m16 9 6 6m0-6-6 6" />}</>}
  </svg>;
}

function Settings() {
  const { quality, inputMode, effects, set } = useGame();
  const panel = useTelemetry(s => s.panel);
  const text = useText().ui.settings;
  const language = useLocaleChoice();
  return <div className="settings-fields">
    <label>{text.language} <select value={language} onChange={e => setLocaleChoice(e.target.value as LocaleChoice)}><option value="auto">{text.languageAuto}</option>{LOCALES.map(id => <option key={id} value={id} lang={id}>{LOCALE_NAMES[id]}</option>)}</select></label>
    <label>{text.quality} <select value={quality} onChange={e => {
      const quality = e.target.value as Quality; set({ quality, resolutionScale: 1, performanceLevel: 0, tier: quality === 'auto' ? matchMedia('(pointer: coarse)').matches ? 'low' : 'laptop' : quality });
    }}>{(['auto', 'laptop', 'low', 'medium', 'high'] as const).map(id => <option key={id} value={id}>{text.qualityOptions[id]}</option>)}</select></label>
    <label className="metrics-toggle"><input type="checkbox" checked={effects} onChange={e => set({ effects: e.target.checked })} /> {text.effects}</label>
    <p className="fineprint">{text.qualityNote}</p>
    <label>{text.renderer} <select value={new URLSearchParams(location.search).get('renderer') ?? 'auto'} onChange={e => {
      const url = new URL(location.href);
      if (e.target.value === 'auto') url.searchParams.delete('renderer'); else url.searchParams.set('renderer', e.target.value);
      location.assign(url);
    }}><option value="auto">{text.rendererAuto}</option><option value="webgl">WebGL 2</option><option value="webgpu">{text.rendererWebgpu}</option></select></label>
    <p className="fineprint">{text.rendererNote}</p>
    <label>{text.camera} <select value={inputMode} onChange={e => set({ inputMode: e.target.value as 'mouse' | 'drag' })}>
      <option value="mouse">{text.mouse}</option><option value="drag">{text.drag}</option>
    </select></label>
    <label className="metrics-toggle"><input type="checkbox" checked={panel} onChange={e => useTelemetry.setState({ panel: e.target.checked })} /> {text.metrics}</label>
    <p className="fineprint">{text.controls}</p>
    <p className="fineprint">{text.keyboardOnly}</p>
    <p className="fineprint">{text.touch}</p>
  </div>;
}

function Terminal() {
  const progress = useGame(s => s.progress);
  const activeTerminal = useGame(s => s.activeTerminal);
  const gateOpen = activeTerminal === 'lab' ? progress.story.labSolved : activeTerminal === 'core' ? progress.story.protocol !== 'none' : progress.door;
  const m = useText(), ui = m.ui.terminal;
  const [text, setText] = useState<string>(activeTerminal === 'lab' ? progress.story.stance === 'confront' ? ui.greetConfront : ui.greetLab : activeTerminal === 'core' ? progress.story.archiveVerified ? ui.greetVerified : ui.greetCore : progress.power ? ui.greetPowered : ui.greet);
  const [busy, setBusy] = useState(false);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  const command = async (command: Command) => {
    if (busy) return;
    setBusy(true); abort.current = new AbortController();
    try {
      const s = useGame.getState();
      const traceId = beginTrace(command, 'deterministic');
      traceStep(traceId, 'interpreted', t().ui.terminal.commandTrace);
      const response = await echoCommands.send(command, s.progress, abort.current.signal);
      const ok = command !== 'unlock' || response.progress.door;
      traceStep(traceId, ok ? 'validated' : 'rejected', response.text);
      if (ok) traceStep(traceId, 'executed', response.text, { changes: stateChanges(s.progress, response.progress) });
      s.save(response.progress, traceId); setText(response.text);
      if (response.progress.door && !s.progress.door) chime('door');
      else if (command === 'unlock' && !response.progress.door) chime('denied');
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setText(t().ui.terminal.interrupted);
    } finally { setBusy(false); }
  };
  return <Modal label={ui.label} className="terminal-dialog">
    <div className="dialog-meta"><span className="status-dot cyan" /> {ui.link} <span>EC—07</span></div>
    <div className="terminal-layout"><aside className="terminal-identity">
    <div className="echo-avatar" aria-hidden="true"><i /><i /><i /><span>◇</span></div>
    <h2>ECHO<span>Environmental Cognitive Heuristic Operator</span></h2>
    <p className="terminal-identity-copy">{ui.motto[0]}<br />{ui.motto[1]}</p>
    <div className="terminal-carrier" aria-hidden="true">{Array.from({ length: 25 }, (_, i) => <i key={i} style={{ height: `${6 + Math.sin(i * 1.9) ** 2 * 26}px` }} />)}</div>
    <span className="terminal-node">LAZARUS · {m.world.zones[activeTerminal]}</span>
    </aside><div className="terminal-conversation"><span className="eyebrow">{ui.transmission}</span>
    <p className="terminal-output" aria-live="polite">{text}</p>
    <div className="terminal-status"><span>{ui.power} <b>{progress.power ? ui.stable : ui.auxiliary}</b></span><span>{ui.gate} <b>{gateOpen ? ui.authorised : ui.locked}</b></span></div>
    {progress.story.protocol !== 'erase' && <button className="ai-invitation" onClick={() => { const section = document.getElementById('echo-local-ai'); section?.focus({ preventScroll: true }); section?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' }); }}><span><b>{ui.inviteTitle}</b><small>{ui.inviteNote}</small></span><span aria-hidden="true">↗</span></button>}
    {activeTerminal === 'containment' && <div className="command-list">
      <button disabled={busy} onClick={() => void command('diagnose')}><span>01</span>{ui.diagnose}<Icon name="arrow" /></button>
      <button disabled={busy} onClick={() => void command('unlock')}><span>02</span>{progress.door ? ui.verifyDoor : ui.authoriseDoor}<Icon name="arrow" /></button>
    </div>}
    <StoryTerminal onResponse={setText} />
    <AiTerminal />
    <button className="text-button terminal-close" onClick={resume}>{ui.close} <span>ESC / ECHO</span></button>
    </div></div>
  </Modal>;
}

function SystemCue() {
  const [cue, setCue] = useState<'power' | 'door' | 'lab' | 'optics' | 'archive' | null>(null);
  const cues = useText().ui.cue;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const unsubscribe = useGame.subscribe((next, previous) => {
      const event = !previous.progress.power && next.progress.power ? 'power' : !previous.progress.door && next.progress.door ? 'door' : !previous.progress.story.labSolved && next.progress.story.labSolved ? 'lab' : !previous.progress.story.escape.opticsSolved && next.progress.story.escape.opticsSolved ? 'optics' : !previous.progress.story.archiveVerified && next.progress.story.archiveVerified ? 'archive' : null;
      if (event) { clearTimeout(timer); setCue(event); timer = setTimeout(() => setCue(null), 4800); }
      if (next.phase === 'intro') { clearTimeout(timer); setCue(null); }
    });
    return () => { unsubscribe(); clearTimeout(timer); };
  }, []);
  if (!cue) return null;
  const text = cues[cue];
  return <div className={`system-cue ${cue}`} key={cue} role="status"><span>{text[0]}</span><strong>{text[1]}</strong><i /></div>;
}

function TouchControls() {
  const phase = useGame(s => s.phase);
  const target = useGame(s => s.target);
  const text = useText().ui.touch;
  if (phase !== 'playing') return null;
  const release = (e: PointerEvent<HTMLButtonElement>) => { controls.touch.delete(e.pointerId); };
  return <div className="touch-controls">
    <div className="dpad" aria-label={text.movement}>
      {([['↑', 0, -1, 'forward'], ['←', -1, 0, 'left'], ['↓', 0, 1, 'back'], ['→', 1, 0, 'right']] as const).map(([label, x, z, name]) =>
        <button key={name} aria-label={text[name]} onPointerDown={e => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          controls.touch.set(e.pointerId, [x, z]);
        }} onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}>{label}</button>)}
    </div>
    <button className="touch-interact" disabled={!target} onClick={() => void interact()}>E<span>{target ? text.interact : text.aim}</span></button>
  </div>;
}

function FirstSteps() {
  const hasBadge = useGame(s => s.progress.story.escape.inventory.includes('badge'));
  const phase = useGame(s => s.phase);
  const target = useGame(s => s.target);
  const [dismissed, setDismissed] = useState(false);
  const text = useText().ui.firstSteps;
  if (dismissed || hasBadge || target || phase !== 'playing') return null;
  const touch = matchMedia('(pointer: coarse)').matches;
  return <aside className="first-steps" aria-label={text.label}><span>{text.eyebrow}</span><strong>{text.title}</strong><p>{touch ? text.touch : text.keyboard}</p><button onClick={() => setDismissed(true)}>{text.dismiss}</button></aside>;
}

function MetricsOverlay() {
  const panel = useTelemetry(s => s.panel);
  const phase = useGame(s => s.phase);
  return panel && phase === 'playing' ? <RuntimeMetrics compact /> : null;
}

export default function App() {
  const s = useGame();
  const m = useText(), app = m.ui.app, zones = m.world.zones;
  const locale = useLocale();
  useEffect(() => { if (location.pathname.replace(/\/$/, '') === '/behind-the-system') openTechnical(); }, []);
  const [settings, setSettings] = useState(false);
  const [resetConfirm, setResetConfirm] = useState(false);
  const intro = s.phase === 'intro';
  const chapterReady = s.ready && (!s.progress.door || s.labReady) && (!s.progress.story.labSolved || s.coreReady);
  const completed = s.phase === 'complete' || (s.phase === 'technical' && s.progress.complete);
  const step = solvedPuzzles(s.progress);
  const hasProgress = s.progress.cell || s.progress.story.escape.inventory.length > 0 || step > 0;
  useEffect(() => { setMuted(s.muted); }, [s.muted]);
  useEffect(() => { const update = () => pauseAudio(document.hidden || ['paused', 'intro', 'complete', 'technical'].includes(s.phase)); update(); document.addEventListener('visibilitychange', update); return () => document.removeEventListener('visibilitychange', update); }, [s.phase]);
  useEffect(() => { setReactorAudio(s.progress.power); }, [s.progress.power, s.phase]);
  const start = () => {
    wakeAudio(s.muted);
    if (s.progress.complete) { s.set({ phase: 'complete' }); return; }
    resume();
  };
  const openSettings = () => {
    setSettings(true);
    if (!intro) s.set({ phase: 'paused' });
    if (document.pointerLockElement) document.exitPointerLock();
  };
  return <main className={intro ? 'experience is-intro' : 'experience'} data-phase={s.phase} data-power={s.progress.power}>
    <LoadBoundary><Suspense fallback={<div className="boot-screen" role="status">{app.boot}<span /></div>}><World /></Suspense></LoadBoundary>
    <div className="cinematic-grain" aria-hidden="true" /><div className="vignette" aria-hidden="true" />
    <SystemCue /><MetricsOverlay /><NarrativeEvents />
    <header className="topbar">
      <div className="wordmark"><span className="brand-symbol">E</span><span>LAZARUS<span className="brand-sub">RESEARCH INITIATIVE</span></span></div>
      <div className="chapter-label"><span className="status-dot" /> {zones[s.progress.story.zone]} <span className="meta-divider">/</span> {app.chapter}</div>
      <div className="tools">
        {!intro && !completed && <button aria-label={app.pause} onClick={() => { s.set({ phase: 'paused' }); if (document.pointerLockElement) document.exitPointerLock(); }}><Icon name="pause" /></button>}
        <button aria-label={s.muted ? app.unmute : app.mute} aria-pressed={s.muted} onClick={() => s.set({ muted: !s.muted })}><Icon name={s.muted ? 'mute' : 'sound'} /></button>
        <button aria-label={app.settings} onClick={openSettings}><Icon name="settings" /></button>
      </div>
    </header>

    {intro && <section className="title-screen" aria-labelledby="game-title">
      <div className="episode"><span /> {app.episode} <span className="episode-no">{app.acts}</span></div>
      <h1 id="game-title">ECHO<span>THE AWAKENING</span></h1>
      <div className="title-rule"><span>{app.archive}</span></div>
      <p className="intro-quote">{app.quote[0]}<br />{app.quote[1]}</p>
      <p className="intro-copy">{app.intro[0]}<br />{app.intro[1]}</p>
      <button className="start-button" disabled={!chapterReady} onClick={start}><span className="button-index">{chapterReady ? '↳' : '·'}</span><span>{!chapterReady ? app.linking : s.progress.complete ? app.seeEnding : hasProgress ? 'CONTINUE EXPERIENCE' : 'START EXPERIENCE'}</span><Icon name="arrow" /></button>
      {s.recovery && <p className="recovery-notice" role="status">{app.recovery[s.recovery]}</p>}
      <div className="start-caption"><span className="tiny-diamond" /> {hasProgress ? app.savedProgress : app.chapterOne} <i /> {hasProgress ? app.resumeSignal : app.noLimit}</div>
      <button className="system-entry" data-open-system onClick={openTechnical}>Behind the System <span>{app.explore}</span></button>
      <div className="intro-controls"><span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> {app.move}</span><span><span className="mouse-icon" /> {app.look}</span><span><kbd>E</kbd> {app.interact}</span></div>
    </section>}

    {intro && <aside className="scene-caption"><div className="caption-line" /><span>{app.facility}</span><strong>{app.project}</strong><small><span className="status-dot" /> {s.progress.power ? app.coreOnline : app.auxiliaryPower}</small></aside>}

    {!intro && !completed && <>
      <section className="objective" aria-label={app.objective}><span className="eyebrow">{app.investigation} / {zones[s.progress.story.zone]} <b>0{step} / 06</b></span><p aria-live="polite">{objective(s.progress)}</p><div className="objective-steps">{[0, 1, 2, 3, 4, 5].map(i => <i key={i} className={step > i ? 'active' : ''} />)}</div><FirstSteps /></section>
      {s.phase === 'playing' && <>
        <div className="entry-shutter" aria-hidden="true" />
        <div className={s.target ? 'crosshair active' : 'crosshair'} aria-hidden="true"><i /><i /></div>
        {s.target && <div className="world-interactions"><button className="interact-prompt" onClick={() => void interact()}><kbd>E</kbd>{targetLabel(s.target)}</button>{s.target.startsWith('valve:') && !s.progress.story.labSolved && <button className="quick-adjust" onClick={() => { const i = Number(s.target!.at(-1)); adjustRegulator(i, (s.progress.story.dials[i] + 1) % 5); }}><kbd>R</kbd> {app.turnRegulator(s.progress.story.dials[Number(s.target.at(-1))])}</button>}</div>}
        <section className="echo-message" aria-label={app.echoMessage}><div><span className="echo-mark">◇</span><span>ECHO <small>{app.channel}</small></span><i /><i /><i /><i /><i /></div><p aria-live="polite">{s.message}</p></section>
        <div className="journal-access"><button onClick={() => openPanel('journal')}><kbd>J</kbd> {app.journal} · {s.progress.story.documents.length} / 7</button><button onClick={() => openPanel('inventory')}><kbd>I</kbd> {app.inventory} · {inventory(s.progress).length}</button></div>
        <div className="game-controls"><kbd>WASD</kbd> {app.move} <kbd>{app.shift}</kbd> {app.run} <kbd>E</kbd> {app.interact} <kbd>ESC</kbd> {app.pauseKey}</div>
        <aside className="inventory-indicator" aria-label={app.cellState}><span className={s.progress.cell ? 'inventory-cell acquired' : 'inventory-cell'} aria-hidden="true"><i /><i /><i /></span><div><small>{app.starterCell}</small><strong>{s.progress.power ? app.cellConnected : s.progress.installed ? app.cellInstalled : s.progress.cell ? app.cellHeld : app.cellSearching}</strong></div></aside>
      </>}
      {s.saveFailed && <p className="save-warning" role="status">{app.saveFailed}</p>}
      <TouchControls />
    </>}

    <footer className="footer"><span><span className="status-dot" /> {intro ? app.standby : s.progress.power ? app.gridStable : app.gridAux}</span><span className="footer-center">{intro ? app.headphones : app.footer}</span><span>{s.backend || app.initialising} <i /> {s.quality === 'auto' && 'AUTO / '}{m.world.quality[s.tier].toUpperCase()}</span></footer>

    {s.phase === 'terminal' && <Terminal key={locale} />}
    {(s.phase === 'paused' || (intro && settings)) && <Modal label={settings ? app.settingsLabel : app.pausedLabel} onEscape={() => { setSettings(false); setResetConfirm(false); if (!intro) resume(); }}>
      <span className="eyebrow">{app.suspended}</span><h2>{settings ? app.settingsTitle : app.pausedTitle}</h2>
      {s.contextLost && <p role="alert">{app.contextLost}</p>}
      <Settings />
      <button className="text-button" data-open-system onClick={() => { setSettings(false); openTechnical(); }}>Behind the System ↗</button>
      <button className="primary-button" onClick={() => { if (s.contextLost) { location.reload(); return; } setSettings(false); setResetConfirm(false); if (!intro) resume(); }}> {s.contextLost ? app.reloadRecover : intro ? app.back : app.resume}<Icon name="arrow" /></button>
      <button className="text-button" onClick={() => setResetConfirm(!resetConfirm)}>{resetConfirm ? app.keepSave : app.restart}</button>
      {resetConfirm && <div className="reset-confirm"><p>{app.restartWarning}</p><button onClick={() => { s.reset(); setSettings(false); setResetConfirm(false); }}>{app.restartConfirm}</button></div>}
    </Modal>}
    {['document', 'journal', 'valve'].includes(s.phase) && <NarrativePanels />}
    {(s.phase === 'mechanism' || s.phase === 'inventory') && <EscapePanels />}
    {s.phase === 'technical' && <LoadBoundary><Suspense fallback={<Modal label="Behind the System" onEscape={closeTechnical}><p role="status">{app.technicalLoading}</p><button onClick={closeTechnical}>{app.back}</button></Modal>}><BehindSystem /></Suspense></LoadBoundary>}
    {s.phase === 'cinematic' && s.cinematic && <section className="cinematic-caption" aria-live="polite"><span className="eyebrow">{m.world.cinema[s.cinematic][0]}</span><h2>{m.world.cinema[s.cinematic][1]}</h2><p>{m.world.cinema[s.cinematic][2]}</p><button className="text-button" onClick={() => s.set({ skipCinematic: true })}>{app.skip}</button></section>}
    {completed && <Ending />}
    <LoadingStatus />
  </main>;
}
