// How Sizeup was opened, for the browser build (S28): a link such as
// app.sizeup.au/?text=12%20Hancock%20St%20Drysdale, read once, as text shared on the phone is.
export type Launch = { action: string | null; data: string | null; text: string | null };

let taken = false;
export function takeLaunch(): Launch | null {
  if (taken) return null;
  taken = true;
  const q = new URLSearchParams(location.search), text = q.get('text') ?? q.get('q'), geo = q.get('geo');
  if (!text && !geo) return null;
  history.replaceState(null, '', location.pathname); // so a reload does not open the same job again
  return { action: geo ? 'VIEW' : 'SEND', data: geo ? `geo:${geo}` : null, text };
}
export const onNewIntent = (_fn: (l: Launch) => void) => ({ remove() {} });
export const launchText = (l: Launch | null) => (l ? [l.data, l.text].filter(Boolean).join('\n') : '');
