import { useEffect, useRef, useState } from 'react';
import { narrativeSound } from './game/audio';
import { updateEscape, type Incident } from './game/escape';
import { useGame } from './game/store';
import { useText } from './i18n/react';

// Start of each line; the words are in the dictionaries, in the same order.
const SCENES: Record<Incident, { duration: number; cues: number[] }> = {
  awakening: { duration: 30000, cues: [0, 4500, 12000, 22000] },
  blackout: { duration: 3600, cues: [0, 1700] },
  interference: { duration: 5500, cues: [0, 2400] },
  security: { duration: 4800, cues: [0, 2000] },
};

export default function NarrativeEvents() {
  const m = useText();
  const phase = useGame(s => s.phase);
  const fixed = useGame(s => s.progress.story.protocol !== 'none');
  const next = useGame(s => {
    const events = s.progress.story.escape.events;
    if (!events.includes('awakening')) return 'awakening';
    if (s.progress.power && !events.includes('blackout')) return 'blackout';
    if (s.progress.story.documents.includes('copy') && !events.includes('interference')) return 'interference';
    if (s.progress.story.escape.waferRead && !events.includes('security')) return 'security';
    return null;
  });
  const [active, setActive] = useState<Incident | null>(null), [line, setLine] = useState(0);
  const elapsed = useRef(0), sounded = useRef(false);
  useEffect(() => {
    if (phase === 'intro' || fixed) { setActive(null); setLine(0); return; }
    if (phase !== 'playing' || active || !next) return;
    elapsed.current = 0; sounded.current = false; setActive(next);
    const s = useGame.getState();
    s.save(updateEscape(s.progress, { events: [...s.progress.story.escape.events, next] }));
  }, [phase, active, next, fixed]);
  useEffect(() => {
    if (!active || phase !== 'playing' || fixed) return;
    const scene = SCENES[active], started = performance.now();
    useGame.getState().set({ incident: active });
    if (!sounded.current) { narrativeSound(active); sounded.current = true; }
    setLine(Math.max(0, scene.cues.filter(at => at <= elapsed.current).length - 1));
    const timers = scene.cues.flatMap((at, index) => at > elapsed.current ? [setTimeout(() => { setLine(index); if (active === 'awakening' && at === 22000) narrativeSound('knock'); }, at - elapsed.current)] : []);
    timers.push(setTimeout(() => { setActive(null); setLine(0); }, Math.max(0, scene.duration - elapsed.current)));
    return () => { elapsed.current += performance.now() - started; timers.forEach(clearTimeout); useGame.getState().set({ incident: null }); };
  }, [active, phase, fixed]);
  if (!active || phase !== 'playing' || fixed) return null;
  return <><div className={`event-shade event-${active}`} aria-hidden="true" /><aside className="narrative-line" role="status"><span>{active === 'awakening' ? m.ui.narrative.awakening : m.ui.narrative.incident}</span><p>{m.world.incidents[active][line]}</p></aside></>;
}
