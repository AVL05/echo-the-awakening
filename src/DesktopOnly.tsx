import { openTechnical } from './game/actions';
import { useGame } from './game/store';
import TechnicalPanel, { useTechnicalRoute } from './TechnicalPanel';
import { useText } from './i18n/react';

// Shown instead of the game: nothing here may load the 3D world or offer the local model.
export default function DesktopOnly() {
  const technical = useGame(s => s.phase === 'technical');
  useTechnicalRoute();
  const { ui } = useText(), text = ui.desktopOnly;
  return <main className="desktop-only">
    <div className="wordmark"><span className="brand-symbol">E</span><span>LAZARUS<span className="brand-sub">RESEARCH INITIATIVE</span></span></div>
    <section aria-labelledby="desktop-only-title">
      <p className="eyebrow">ECHO / THE AWAKENING</p>
      <h1 id="desktop-only-title">{text.title}</h1>
      <p>{text.intro}</p>
      <ul>
        {text.requirements.map(({ name, use }) => <li key={name}><strong>{name}</strong>{use}</li>)}
      </ul>
      <p>{text.open.before}<b>{location.host}</b>{text.open.after}</p>
      <button className="primary-button" data-open-system onClick={openTechnical}>Behind the System <span>{ui.app.explore}</span></button>
    </section>
    {technical && <TechnicalPanel withoutGame />}
  </main>;
}
