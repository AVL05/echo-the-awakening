import { lazy, Suspense, useEffect } from 'react';
import { closeTechnical, openTechnical } from './game/actions';
import { LoadBoundary } from './Boot';
import Modal from './Modal';
import { useText } from './i18n/react';

const BehindSystem = lazy(() => import('./BehindSystem'));

export function useTechnicalRoute() {
  useEffect(() => { if (location.pathname.replace(/\/$/, '') === '/behind-the-system') openTechnical(); }, []);
}

export default function TechnicalPanel({ withoutGame = false }: { withoutGame?: boolean }) {
  const text = useText().ui.app;
  return <LoadBoundary><Suspense fallback={<Modal label="Behind the System" onEscape={closeTechnical}><p role="status">{text.technicalLoading}</p><button onClick={closeTechnical}>{text.back}</button></Modal>}><BehindSystem withoutGame={withoutGame} /></Suspense></LoadBoundary>;
}
