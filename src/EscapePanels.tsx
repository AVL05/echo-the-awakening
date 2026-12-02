import { useState } from 'react';
import Modal from './Modal';
import { ProtocolConfirmation } from './StoryPanels';
import { adjustSupply, resume, runEscapeAction, runStoryAction } from './game/actions';
import { useText } from './i18n/react';
import { inventory, traceBeam, type EscapeOperation, type ItemId, type Mechanism } from './game/escape';
import { useGame } from './game/store';

function Inventory({ mechanism, onResponse }: { mechanism?: Mechanism; onResponse: (text: string) => void }) {
  const p = useGame(s => s.progress);
  const m = useText(), text = m.ui.escape, objects = m.world.items;
  const [selected, select] = useState<ItemId | null>(null);
  const items = inventory(p);
  const active = selected && items.includes(selected) ? selected : items[0];
  return <section className="escape-inventory" aria-label={text.inventoryLabel}>
    <span className="eyebrow">{text.inventoryEyebrow}</span>
    {items.length === 0 ? <p>{text.empty}</p> : <>
      <div className="inventory-items">{items.map(id => <button key={id} aria-pressed={id === active} onClick={() => select(id)}>{objects[id].name}</button>)}</div>
      {active && <article><h3>{objects[active].name}</h3><p>{objects[active].detail}</p>{mechanism && p.story.protocol === 'none' && <button className="text-button" onClick={() => onResponse(runEscapeAction('use', `${active}:${mechanism}`).text)}>{text.useIn(m.world.mechanisms[mechanism])}</button>}</article>}
    </>}
    <p className="fineprint">{p.story.escape.cellDocked && text.installed.cell}{p.story.escape.fuseInstalled && text.installed.fuse}{p.story.escape.lensInstalled && text.installed.lens}{p.story.escape.waferRead && text.installed.wafer}</p>
  </section>;
}

function MechanismPanel({ mechanism }: { mechanism: Mechanism }) {
  const p = useGame(s => s.progress), e = p.story.escape;
  const fixed = p.story.protocol !== 'none';
  const m = useText(), text = m.ui.escape, title = m.world.mechanisms[mechanism];
  const [feedback, setFeedback] = useState('');
  const [code, setCode] = useState('');
  const lines = useGame(s => s.powerLines);
  const [route, setRoute] = useState(() => e.finalRoute === 'preserve' ? ['aux', 'human', 'aux'] : e.finalRoute === 'erase' ? ['off', 'none', 'aux'] : ['main', 'echo', 'main']);
  const perform = (name: EscapeOperation, value = '') => setFeedback(runEscapeAction(name, value).text);
  const beam = traceBeam(e.mirrors);
  return <Modal label={title} className="escape-dialog">
    <span className="eyebrow">{text.localControl}</span><h2>{title}</h2>
    {mechanism === 'clock' && <><div className="stopped-clock" aria-label={text.clockLabel}>04<span>:</span>17</div><p>{text.clockText}</p></>}
    {mechanism === 'locker' && <><p>{text.lockerText.before}<strong>{text.lockerText.strong}</strong>{text.lockerText.after}</p><form onSubmit={event => { event.preventDefault(); perform('locker', code); }}><label>{text.code}<input value={code} onChange={event => setCode(event.target.value)} inputMode="numeric" pattern="[0-9]{4}" maxLength={4} autoComplete="off" required disabled={e.locker} /></label><button className="primary-button" disabled={e.locker}>{e.locker ? text.lockerOpen : text.checkLock}</button></form></>}
    {mechanism === 'relay' && <><p>{text.relayText.before}<strong>{text.relayText.strong}</strong>{text.relayText.after}</p><dl className="mechanism-state"><div><dt>{text.cellTerm}</dt><dd>{e.cellDocked || p.installed ? text.cellDocked : text.cellEmpty}</dd></div><div><dt>{text.protection}</dt><dd>{e.fuseInstalled ? text.fuseIn : text.fuseOut}</dd></div></dl><div className="circuit-lines">{m.world.powerLineNames.map((label, i) => <label key={i}><input type="checkbox" checked={e.powerRouted ? i !== 1 : lines[i] === '1'} disabled={e.powerRouted} onChange={() => adjustSupply(i)} />{label}<span aria-hidden="true">{(e.powerRouted ? i !== 1 : lines[i] === '1') ? '●' : '○'}</span></label>)}</div><button className="primary-button" disabled={e.powerRouted && p.power} onClick={() => perform('power', lines)}>{!e.powerRouted ? text.energise : p.power ? text.booted : text.reconnect}</button></>}
    {mechanism === 'cabinet' && <><p>{text.cabinetText}</p>{e.cabinetOpen && <p role="status">{text.cabinetOpen}</p>}</>}
    {mechanism === 'optics' && <><p>{text.opticsText.before}<strong>{text.opticsText.strong}</strong>{text.opticsText.after}</p>
      <svg className="optical-board" viewBox="0 0 320 280" role="img" aria-label={!e.lensInstalled ? text.noLens : text.beam(beam.human)}>
        <rect x="50" y="20" width="180" height="180" fill="none" stroke="currentColor" opacity=".4" />
        {[110, 170].map(value => <g key={value} opacity=".2"><path d={`M${value} 20V200`} stroke="currentColor" /><path d={`M50 ${value - 30}H230`} stroke="currentColor" /></g>)}
        {e.lensInstalled && <polyline points={beam.path.map(([x, y]) => `${50 + (x + .5) * 60},${20 + (y + .5) * 60}`).join(' ')} fill="none" stroke={beam.human ? '#a6d9c6' : '#d5b185'} strokeWidth="3" />}
        {[[140, 110], [140, 50], [200, 50]].map(([x, y], i) => <g key={i}><line x1={x - 16} x2={x + 16} y1={e.mirrors[i] === '0' ? y + 16 : y - 16} y2={e.mirrors[i] === '0' ? y - 16 : y + 16} stroke="#eeeee5" strokeWidth="5" /><text x={x - 24} y={y - 21} fill="currentColor">{'ABC'[i]}</text></g>)}
        <text x="6" y="95" fill="currentColor" fontSize="11">{text.lens}</text><circle cx="140" cy="230" r="7" fill="#8b5c4f" /><text x="140" y="260" textAnchor="middle" fill="currentColor" fontSize="11">ECHO</text><circle cx="200" cy="230" r="7" fill="#a6d9c6" /><text x="230" y="260" textAnchor="middle" fill="currentColor" fontSize="11">{text.human}</text>
      </svg>
      <div className="story-choices">{['A', 'B', 'C'].map((label, i) => <button key={label} disabled={!e.lensInstalled || e.opticsSolved} onClick={() => perform('mirrors', [...e.mirrors].map((value, index) => index === i ? value === '0' ? '1' : '0' : value).join(''))}>{text.turnMirror(label, e.mirrors[i] === '0' ? '/' : '\\')}</button>)}</div><button className="primary-button" disabled={!e.lensInstalled || e.opticsSolved} onClick={() => perform('optics')}>{e.opticsSolved ? text.waferRecovered : text.verifyReceiver}</button></>}
    {mechanism === 'reader' && <><p>{text.readerText}</p>{e.waferRead && <p className="action-result">{text.readerDone}</p>}</>}
    {mechanism === 'secret' && <><p>{e.lensInstalled ? text.secretLit : text.secretDark}</p><button className="primary-button" disabled={!e.lensInstalled} onClick={() => perform('secret')}>{text.examine}</button>{e.secret && <blockquote>{text.secretQuote}</blockquote>}</>}
    {mechanism === 'continuity' && <><p>{text.continuityText}</p><div className="continuity-controls">{(['archive', 'authority', 'exit'] as const).map((id, i) => <label key={id}>{text.controls[id].label}<select aria-label={text.controls[id].label} value={route[i]} disabled={e.finalRoute !== 'none'} onChange={event => setRoute(route.map((value, index) => index === i ? event.target.value : value))}>{Object.entries(text.controls[id].options).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>)}</div><p className="fineprint">{fixed ? text.executed : text.locking}</p>{e.finalRoute === 'none' ? <button className="primary-button" onClick={() => perform('continuity', route.join(':'))}>{text.validate}</button> : <><p className="action-result">{text.route(e.finalRoute === 'preserve', fixed)}</p>{!fixed && <button className="text-button" onClick={() => perform('continuity', 'reset')}>{text.reconfigure}</button>}</>}</>}
    {mechanism === 'continuity' && e.finalRoute !== 'none' && <ProtocolConfirmation onResponse={setFeedback} />}
    {feedback && <p className="mechanism-feedback" role="status">{feedback}</p>}
    <Inventory mechanism={mechanism} onResponse={setFeedback} />
    <div className="escape-panel-actions"><button className="text-button" disabled={fixed} onClick={() => setFeedback(runStoryAction('request_hint', ({ locker: 'locker', clock: 'locker', relay: 'power', cabinet: 'optics', optics: 'optics', secret: 'optics', reader: 'archive', continuity: 'continuity' } as const)[mechanism]).text)}>{text.askEcho}</button><button className="primary-button" onClick={resume}>{text.backToFacility}</button></div>
  </Modal>;
}

export default function EscapePanels() {
  const phase = useGame(s => s.phase), mechanism = useGame(s => s.mechanism);
  const [feedback, setFeedback] = useState('');
  const text = useText().ui.escape;
  if (phase === 'inventory') return <Modal label={text.inventoryPanel} className="escape-dialog"><span className="eyebrow">{text.equipment}</span><h2>{text.inventoryTitle}</h2><Inventory onResponse={setFeedback} />{feedback && <p role="status">{feedback}</p>}<p className="fineprint">{text.inventoryNote}</p><button className="primary-button" onClick={resume}>{text.closeInventory}</button></Modal>;
  return phase === 'mechanism' && mechanism ? <MechanismPanel key={mechanism} mechanism={mechanism} /> : null;
}
