import { useState } from 'react';
import { useGame } from './game/store';
import { DOCUMENTS, type DocumentId } from './game/story';
import { useText } from './i18n/react';
import { echoDialogue } from './game/escape';

export default function EvidenceBoard() {
  const p = useGame(s => s.progress);
  const m = useText(), text = m.ui.evidence, records = m.world.documents;
  const docs = p.story.documents;
  const [left, setLeft] = useState<DocumentId | ''>('');
  const [right, setRight] = useState<DocumentId | ''>('');
  const selected = [docs.includes(left as DocumentId) ? left : docs[0], docs.includes(right as DocumentId) ? right : docs.at(-1)];
  return <section className="evidence-board" aria-label={text.label}>
    <h3>{text.title}</h3>
    <p className="fineprint">{text.note}</p>
    <blockquote><span className="eyebrow">{text.claim}</span><p>{echoDialogue('incident', p)}</p></blockquote>
    {docs.length === 0 ? <p>{text.empty}</p> : <div className="evidence-columns">{selected.map((id, i) => <article key={i}>
      <label>{text.document(i + 1)}<select aria-label={text.document(i + 1)} value={id ?? ''} onChange={event => (i === 0 ? setLeft : setRight)(event.target.value as DocumentId)}>{docs.map(key => <option key={key} value={key}>{records[key].title}</option>)}</select></label>
      {id && <><span className="eyebrow">{records[id].code} / {m.world.zones[DOCUMENTS[id].zone]}</span><h4>{records[id].title}</h4><p className="document-body">{records[id].text}</p></>}
    </article>)}</div>}
    {p.story.escape.waferRead && <article className="independent-record"><span className="eyebrow">{text.independent}</span><h4>{text.dependencies}</h4><p>{text.dependenciesText}</p><p className="fineprint">{text.dependenciesNote}</p></article>}
    {p.story.escape.secret && <blockquote>{text.secret}</blockquote>}
  </section>;
}
