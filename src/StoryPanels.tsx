import { useState } from 'react';
import Modal from './Modal';
import EvidenceBoard from './EvidenceBoard';
import { adjustRegulator, openTechnical, resume, runStoryAction } from './game/actions';
import { useGame } from './game/store';
import { useText } from './i18n/react';
import { DOCUMENTS, EVENTS, updateStory, type EventId, type Protocol } from './game/story';
import { echoDialogue, solvedPuzzles } from './game/escape';

export function StoryTerminal({ onResponse }: { onResponse: (text: string) => void }) {
  const { progress: p, activeTerminal } = useGame();
  const s = p.story;
  const m = useText(), text = m.ui.story;
  const perform = (name: Parameters<typeof runStoryAction>[0], value = '') => onResponse(runStoryAction(name, value).text);
  if (s.protocol !== 'none') return <p className="protocol-fixed" role="status">{text.fixed(s.protocol === 'preserve')}</p>;
  return <div className="story-terminal">
    <section className="echo-dialogue" aria-label={text.dialogue}><span className="eyebrow">{text.conversation}</span><div className="story-choices">{Object.entries(text.topics).map(([topic, label]) => <button key={topic} onClick={() => onResponse(echoDialogue(topic, p))}>{label}</button>)}</div><p className="fineprint">{text.evidenceNote}</p></section>
    {activeTerminal === 'lab' && <section aria-label={text.calibrationLabel}><span className="eyebrow">{text.calibrationEyebrow}</span><p>{m.world.channels.join(' / ')}</p><div className="dial-readout">{s.dials.map((value, i) => <span key={i}><small>{['C', 'R', 'A'][i]}</small>{value}</span>)}</div><p className="fineprint">{text.calibrationNote}</p><button className="primary-button" onClick={() => perform('calibrate', s.dials.join(''))}>{s.labSolved ? text.verifyCircuit : text.validateCircuit}</button></section>}
    {s.documents.includes('copy') && <section aria-label={text.answerLabel}><span className="eyebrow">{text.answerEyebrow}</span><p>{s.stance === 'confront' ? text.answerConfront : s.stance === 'trust' ? text.answerTrust : text.answerOpen}</p><div className="story-choices"><button aria-pressed={s.stance === 'trust'} onClick={() => perform('record_decision', 'trust')}>{text.trust}</button><button aria-pressed={s.stance === 'confront'} onClick={() => perform('record_decision', 'confront')}>{text.confront}</button></div></section>}
    {activeTerminal === 'core' && <section aria-label={text.chronologyLabel}><span className="eyebrow">{text.chronologyEyebrow}</span><p>{text.chronologyNote}</p><details><summary>{text.compare}</summary><EvidenceBoard /></details><div className="timeline-input">{[0, 1, 2].map(i => <label key={i}>{text.event(i + 1)}<select aria-label={text.event(i + 1)} value={s.order[i] ?? ''} disabled={s.archiveVerified} onChange={e => {
      const order: typeof s.order = [s.order[0] ?? '', s.order[1] ?? '', s.order[2] ?? '']; order[i] = e.target.value as EventId;
      useGame.getState().save(updateStory(useGame.getState().progress, { order }));
    }}><option value="" disabled>{text.selectEvent}</option>{EVENTS.map(id => <option key={id} value={id}>{m.world.events[id]}</option>)}</select></label>)}</div><button className="primary-button" onClick={() => perform('verify_archive', s.order.join(','))}>{s.archiveVerified ? text.verified : text.verify}</button></section>}
    {activeTerminal === 'core' && <ProtocolConfirmation onResponse={onResponse} />}
    <button className="text-button" onClick={() => perform('request_hint')}>{text.hint}</button>
  </div>;
}

export function ProtocolConfirmation({ onResponse }: { onResponse: (text: string) => void }) {
  const s = useGame(state => state.progress.story);
  const [confirm, setConfirm] = useState<Protocol>('none');
  const text = useText().ui.story;
  const perform = (name: Parameters<typeof runStoryAction>[0], value = '') => onResponse(runStoryAction(name, value).text);
  return <>{s.archiveVerified && <section className="protocol-choice" aria-label={text.protocolLabel}><span className="eyebrow">{text.protocolEyebrow}</span><p>{text.protocolNote}</p>{!s.documents.includes('consent') || s.stance === 'undecided' ? <p className="fineprint">{text.protocolLocked}</p> : s.protocol !== 'none' ? <p role="status">{text.protocolDone(s.protocol === 'preserve')}</p> : <>
      <p className="fineprint">{text.protocolPanel}</p><div className="story-choices"><button disabled={s.escape.finalRoute !== 'preserve'} onClick={() => setConfirm('preserve')}>{text.confirmCustody}</button><button disabled={s.escape.finalRoute !== 'erase'} onClick={() => setConfirm('erase')}>{text.confirmIsolation}</button></div>
      {confirm !== 'none' && <div className="reset-confirm"><p>{confirm === 'erase' ? text.eraseConsequence : text.preserveConsequence} {text.permanent}</p><button onClick={() => { perform('choose_protocol', confirm); setConfirm('none'); }}>{confirm === 'erase' ? text.confirmErase : text.confirmPreserve}</button><button onClick={() => setConfirm('none')}>{text.keepLooking}</button></div>}
    </>}</section>}</>;
}

export function NarrativePanels() {
  const s = useGame();
  const [shownHint, setShownHint] = useState('');
  const m = useText(), text = m.ui.panels;
  if (s.phase === 'valve') return <Modal label={text.regulatorLabel}><span className="eyebrow">{text.regulatorEyebrow}</span><h2>{m.world.channels[s.valve]}</h2><p>{text.regulatorNote}</p><label>{text.units} <select aria-label={text.regulatorUnits} value={s.progress.story.dials[s.valve]} disabled={s.progress.story.labSolved} onChange={e => {
    adjustRegulator(s.valve, Number(e.target.value));
  }}>{[0, 1, 2, 3, 4].map(n => <option key={n} value={n}>{n}</option>)}</select></label><p className="fineprint">{text.reading(s.progress.story.dials.join(' / '), s.progress.story.dials.reduce((sum, n) => sum + n, 0))}</p><button className="primary-button" onClick={resume}>{text.backToLab}</button></Modal>;
  if (s.phase === 'document' && s.document) {
    const doc = m.world.documents[s.document];
    return <Modal label={text.documentLabel} className="document-dialog"><span className="eyebrow">{doc.code} / {m.world.zones[DOCUMENTS[s.document].zone]}</span><h2>{doc.title}</h2><p className="document-body">{doc.text}</p><p className="fineprint">{text.documentNote}</p><button className="primary-button" onClick={resume}>{text.saveContinue}</button></Modal>;
  }
  if (s.phase === 'journal') return <Modal label={text.journalLabel} className="journal-dialog"><span className="eyebrow">{text.journalEyebrow}</span><h2>{text.journalTitle}</h2>
    <EvidenceBoard />
    <details><summary>{text.confirmedEvents}</summary><ul className="event-log">
      <li>{s.progress.power ? text.log.powered : text.log.unpowered}</li>
      {s.progress.story.labSolved && <li>{text.log.lab}</li>}
      {s.progress.story.escape.opticsSolved && <li>{text.log.optics}</li>}
      {s.progress.story.archiveVerified && <li>{text.log.archive}</li>}
      {s.progress.story.stance !== 'undecided' && <li>{s.progress.story.stance === 'trust' ? text.log.trust : text.log.confront}</li>}
      {s.progress.story.protocol !== 'none' && <li>{s.progress.story.protocol === 'erase' ? text.log.erase : text.log.preserve}</li>}
    </ul></details>
    <button className="text-button" onClick={() => setShownHint(runStoryAction('request_hint').text)}>{text.optionalHint(s.progress.story.stats.hints)}</button>{shownHint && <p role="status">{shownHint}</p>}<button className="primary-button" onClick={resume}>{text.closeJournal}</button>
  </Modal>;

  return null;
}

export function Ending() {
  const s = useGame(); const story = s.progress.story;
  const text = useText().ui.ending, quotes = text.quotes;
  const preserved = story.protocol === 'preserve';
  const minutes = Math.floor(story.stats.seconds / 60), seconds = Math.floor(story.stats.seconds % 60);
  return <section className="ending" aria-labelledby="ending-title"><span className="eyebrow">LAZARUS / {preserved ? text.continuity : text.isolation}</span><div className="ending-mark">{preserved ? '◇' : '∅'}</div><h1 id="ending-title">{preserved ? text.preserveTitle : text.eraseTitle}</h1><p>{preserved ? text.preserveText : text.eraseText}</p><blockquote>{preserved ? story.stance === 'confront' ? quotes.preserveConfront : quotes.preserveTrust : story.stance === 'confront' ? quotes.eraseConfront : quotes.eraseTrust}<cite>{text.cite}</cite></blockquote><dl className="ending-stats"><div><dt>{text.stats.time}</dt><dd>{minutes}:{String(seconds).padStart(2, '0')}</dd></div><div><dt>{text.stats.documents}</dt><dd>{story.documents.length} / {Object.keys(DOCUMENTS).length}</dd></div><div><dt>{text.stats.puzzles}</dt><dd>{solvedPuzzles(s.progress)} / 6</dd></div><div><dt>{text.stats.hints}</dt><dd>{story.stats.hints}</dd></div><div><dt>{text.stats.mistakes}</dt><dd>{story.stats.mistakes}</dd></div><div><dt>{text.stats.inferences}</dt><dd>{story.stats.inferences}</dd></div></dl>{story.escape.secret && <p className="secret-epilogue">{preserved ? text.secretPreserve : text.secretErase}</p>}<span className="ending-chapter">{text.end} · {story.stance === 'confront' ? text.demanded : text.trusted}</span><div className="ending-actions"><button className="primary-button" data-open-system onClick={openTechnical}>Behind the System ↗</button><button className="text-button" onClick={s.reset}>{text.newGame}</button></div></section>;
}
