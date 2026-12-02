import { useEffect, useState } from 'react';
import { aiIsBusy, echoAi, useEchoAi, type Interpretation } from './controller';
import { DOWNLOAD_ESTIMATE_MB, MAX_INPUT_CHARS, MODEL_ID } from './model';
import { checkCapabilities, useCapabilities } from './capabilities';
import { useGame } from '../game/store';
import { useText } from '../i18n/react';

export default function AiTerminal() {
  const text = useText().ai.terminal;
  const ai = useEchoAi();
  const isolated = useGame(s => s.progress.story.protocol === 'erase');
  const [input, setInput] = useState('');
  const [reply, setReply] = useState<Interpretation | null>(null);
  const [outcome, setOutcome] = useState('');
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const caps = useCapabilities();
  const [seconds, setSeconds] = useState(0);
  useEffect(() => { if (['off', 'error', 'loading'].includes(ai.status)) { setReply(null); setOutcome(''); } }, [ai.status]);
  useEffect(() => { if (caps.status === 'unchecked') void checkCapabilities(); }, [caps.status]);
  useEffect(() => { setSeconds(0); if (!['generating', 'loading'].includes(ai.status)) return; const started = performance.now(); const timer = setInterval(() => setSeconds(Math.floor((performance.now() - started) / 1000)), 1000); return () => clearInterval(timer); }, [ai.status]);
  const busy = aiIsBusy(ai);
  const compatible = caps.status === 'available';
  const real = ai.status === 'ready' || ai.status === 'generating';
  return <section className="ai-terminal" id="echo-local-ai" tabIndex={-1} aria-label={text.label} data-ai-status={ai.status}>
    <div className="ai-heading"><span>{text.heading}</span><b>{real ? text.localModel : text.deterministic}</b></div>
    {!isolated && !real && !busy && <div className="ai-brief"><h3>{text.briefTitle}</h3><p>{text.brief}</p><dl><div><dt>{text.download}</dt><dd>{text.downloadValue}</dd></div><div><dt>{text.requirements}</dt><dd>{text.requirementsValue}</dd></div><div><dt>{text.responseTime}</dt><dd>{text.responseTimeValue}</dd></div></dl></div>}
    {!isolated && <form onSubmit={async event => {
      event.preventDefault(); setError(''); setOutcome(''); setReply(null);
      try { const result = await echoAi.interpret(input); if (result) { setReply(result); setInput(''); } }
      catch (error) { setError(error instanceof Error ? error.message : text.interpretFailed); }
    }}>
      <label htmlFor="echo-instruction">{text.instruction}</label>
      <div className="ai-input-row"><input id="echo-instruction" name="instruction" value={input} onChange={event => setInput(event.target.value)} maxLength={MAX_INPUT_CHARS} autoComplete="off" placeholder={text.placeholder} disabled={busy} required /><button type="submit" disabled={busy}>{text.send}</button></div>
    </form>}
    {busy && <div className="ai-processing" role="status"><span className="processing-orbit" aria-hidden="true" /><span>{ai.status === 'generating' ? text.processing : ai.message} <b aria-hidden="true">{seconds} s</b><small>{text.processingNote}</small></span><button onClick={() => echoAi.stop()}>{text.cancel}</button></div>}
    {reply && <div className="ai-answer" aria-live="polite"><small>{reply.origin === 'llm' ? text.llmOrigin : text.rulesOrigin}</small><p>{reply.plan.reply}</p>{!reply.proposal && reply.result && <p className={reply.result.ok ? 'action-result' : 'action-result rejected'}>{text.game}: {reply.result.text}</p>}
      {reply.proposal && !outcome && <div className="ai-proposal"><strong>{text.proposals[reply.proposal.name]}</strong><span>{text.recheck} {reply.proposal.value && text.interpretedValue(reply.proposal.value)} {reply.proposal.name === 'choose_protocol' && (reply.proposal.value === 'erase' ? text.eraseWarning : text.preserveWarning)}</span><div><button onClick={() => {
        try { const result = echoAi.confirm(reply.proposal!); setOutcome(`${result.ok ? text.game : text.rejected}: ${result.text}`); }
        catch (error) { setError(error instanceof Error ? error.message : text.executeFailed); }
      }}>{text.confirm}</button><button onClick={() => { echoAi.discard(); setOutcome(text.discardedOutcome); }}>{text.discard}</button></div></div>}
      {outcome && <p className="action-result">{outcome}</p>}
    </div>}
    {error && <p className="ai-error" role="alert">{error}</p>}
    <div className="ai-model-controls">
      <p className="ai-state" role="status">{isolated ? text.isolated : !compatible ? caps.reason : ai.message}</p>
      {ai.status === 'loading' && <label className="ai-progress">{text.loadProgress(Math.round(ai.progress * 100))}<progress max={1} value={ai.progress} /></label>}
      {!compatible && caps.status !== 'checking' && <button onClick={() => void checkCapabilities()}>{text.check}</button>}
      {compatible && !isolated && !real && !busy && <button className="ai-load" onClick={() => { setDeleting(false); void echoAi.load(); }}>{ai.cached ? text.loadCached : text.downloadButton(DOWNLOAD_ESTIMATE_MB)}</button>}
      {(real || busy) && <button className="ai-stop" onClick={() => echoAi.stop()}>{busy ? text.cancelAi : text.releaseAi}</button>}
      <details className="ai-model-info"><summary>{text.infoSummary}</summary><p>{text.infoModel}</p><p>{text.infoPrivacy}</p><p>{text.infoLimits}</p><a href="/QWEN-LICENSE.txt" target="_blank" rel="noreferrer">{text.license}</a>
        <button disabled={busy} className="ai-delete" onClick={() => { if (deleting) { setDeleting(false); void echoAi.clearCache(); } else setDeleting(true); }}>{deleting ? text.confirmDelete : text.delete}</button>
      </details>
    </div>
    <details className="ai-diagnostics"><summary>{text.diagnostics}</summary><pre>{JSON.stringify({ model: MODEL_ID, status: ai.status, [text.cachedKey]: ai.cached, [text.turnsKey]: ai.history.length, operations: ai.diagnostics.map(d => ({ origin: d.origin, input: d.input, actions: d.actions, outcome: d.outcome, elapsedMs: d.elapsedMs, tokens: d.tokens })) }, null, 2)}</pre></details>
  </section>;
}
