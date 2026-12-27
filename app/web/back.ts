// The browser's Back, for the browser build (S28): react-native-web has no BackHandler, so Back left the
// page and dropped the job. A spare history entry is kept in front of the page: Back lands on the page's own
// entry, the app is asked as on Android (last to listen first), and if it did something the spare is taken
// up again. If nothing answered, Back goes on and leaves, as it would have.
type Listener = () => boolean | null | undefined;
const listeners: Listener[] = [];
const MARK = 'sizeupBack';
const onSpare = () => !!(history.state as Record<string, unknown> | null)?.[MARK];
let started = false;

/** Only after a tap or a key: browsers skip entries that a page adds by itself. */
const arm = () => { if (!onSpare()) history.pushState({ [MARK]: true }, ''); };

function back() {
  if (onSpare()) return; // forward again, below
  for (const l of [...listeners].reverse()) if (l()) { history.forward(); return; }
  history.back();
}

function start() {
  if (started) return;
  started = true;
  addEventListener('pointerup', arm, true);
  addEventListener('keydown', arm, true);
  addEventListener('popstate', back);
}

const BackHandler = {
  exitApp() {},
  addEventListener(_event: string, l: Listener) {
    start();
    listeners.push(l);
    return { remove() { const i = listeners.indexOf(l); if (i >= 0) listeners.splice(i, 1); } };
  },
};
export default BackHandler;
