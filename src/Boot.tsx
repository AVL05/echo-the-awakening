import { Component, useEffect, useState, type ReactNode } from 'react';
import { useGame } from './game/store';
import { useText } from './i18n/react';

export function reloadCompatible() { const url = new URL(location.href); url.searchParams.set('renderer', 'webgl'); location.assign(url); }
export class LoadBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (this.state.failed) return <LoadError />;
    return this.props.children;
  }
}
function LoadError() {
  const { ui } = useText();
  return <div className="graphics-error" role="alert"><h2>{ui.boot.failedTitle}</h2><p>{ui.boot.failed}</p><button onClick={() => location.reload()}>{ui.app.reloadRecover}</button><button onClick={reloadCompatible}>{ui.boot.tryWebgl}</button></div>;
}
export function LoadingStatus() {
  const text = useText().ui.boot;
  const ready = useGame(s => s.ready && (!s.progress.door || s.labReady) && (!s.progress.story.labSolved || s.coreReady)), backend = useGame(s => s.backend);
  const preparing = useGame(s => s.progress.door && !s.labReady ? 'lab' : s.progress.story.labSolved && !s.coreReady ? 'core' : null);
  const [slow, setSlow] = useState(false);
  useEffect(() => { if (ready) return; const timer = setTimeout(() => setSlow(true), 15000); return () => clearTimeout(timer); }, [ready]);
  if (ready && !preparing) return null;
  return <section className="loading-status" aria-label={text.label}><div role="status"><span className="processing-orbit" aria-hidden="true" />{!backend ? text.downloading : preparing ? text.preparingZone(text[preparing]) : text.preparing(backend)}<progress aria-label={text.progress} /></div><small>{text.noAiDownload}</small>{slow && <><p>{text.slow}</p><button onClick={() => location.reload()}>{text.retry}</button><button onClick={reloadCompatible}>{text.webgl}</button></>}</section>;
}
