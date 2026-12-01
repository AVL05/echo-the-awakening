import { useState } from 'react';
import App from './App';
import DesktopOnly from './DesktopOnly';

// Phones and tablets: the primary pointer is a finger. Computers with a touch screen keep reporting
// their mouse or trackpad as primary, so touch support and the user agent are deliberately ignored.
export const TOUCH_ONLY_QUERY = '(hover: none) and (pointer: coarse)';

export default function Root() {
  // Decided once per load. Reacting to changes would let a momentary one load the 3D world on a phone,
  // or unmount a session in progress; reloading re-evaluates after attaching a mouse.
  const [touchOnly] = useState(() => matchMedia(TOUCH_ONLY_QUERY).matches);
  return touchOnly ? <DesktopOnly /> : <App />;
}
