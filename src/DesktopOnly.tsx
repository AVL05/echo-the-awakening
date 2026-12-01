import { openTechnical } from './game/actions';
import { useGame } from './game/store';
import TechnicalPanel, { useTechnicalRoute } from './TechnicalPanel';

// Shown instead of the game: nothing here may load the 3D world or offer the local model.
export default function DesktopOnly() {
  const technical = useGame(s => s.phase === 'technical');
  useTechnicalRoute();
  return <main className="desktop-only">
    <div className="wordmark"><span className="brand-symbol">E</span><span>LAZARUS<span className="brand-sub">RESEARCH INITIATIVE</span></span></div>
    <section aria-labelledby="desktop-only-title">
      <p className="eyebrow">ECHO / THE AWAKENING</p>
      <h1 id="desktop-only-title">Necesitas un ordenador para jugar.</h1>
      <p>ECHO es una experiencia 3D en primera persona. No está disponible en teléfonos ni tabletas.</p>
      <ul>
        <li><strong>Teclado</strong>Para caminar, interactuar y consultar el registro.</li>
        <li><strong>Ratón o panel táctil</strong>Para mirar alrededor.</li>
        <li><strong>GPU capaz</strong>Aceleración gráfica por hardware activada y un navegador con WebGL 2 o WebGPU.</li>
      </ul>
      <p>Abre <b>{location.host}</b> en tu ordenador. En un equipo convertible, activa el modo portátil y recarga la página.</p>
      <button className="primary-button" data-open-system onClick={openTechnical}>Behind the System <span>Explorar la ingeniería ↗</span></button>
    </section>
    {technical && <TechnicalPanel withoutGame />}
  </main>;
}
