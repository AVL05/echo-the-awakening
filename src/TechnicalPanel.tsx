import { lazy, Suspense, useEffect } from 'react';
import { closeTechnical, openTechnical } from './game/actions';
import { LoadBoundary } from './Boot';
import Modal from './Modal';

const BehindSystem = lazy(() => import('./BehindSystem'));

export function useTechnicalRoute() {
  useEffect(() => { if (location.pathname.replace(/\/$/, '') === '/behind-the-system') openTechnical(); }, []);
}

export default function TechnicalPanel({ withoutGame = false }: { withoutGame?: boolean }) {
  return <LoadBoundary><Suspense fallback={<Modal label="Behind the System" onEscape={closeTechnical}><p role="status">Cargando el apartado técnico…</p><button onClick={closeTechnical}>Volver</button></Modal>}><BehindSystem withoutGame={withoutGame} /></Suspense></LoadBoundary>;
}
