/// <reference types="jest" />
// What is missing ("No wind forecast", "Road closures not loaded") shows once, then goes.
import { act, render, screen } from '@testing-library/react-native';
import { forgetToasts, TOAST_MS, Toasts } from '../../src/Toast.tsx';
import { WindBox } from '../../src/WindBox.tsx';

const later = async (ms: number) => { await act(async () => { await jest.advanceTimersByTimeAsync(ms); }); };
beforeEach(() => { jest.useFakeTimers(); forgetToasts(); });
afterEach(() => jest.useRealTimers());

test('a toast shows when it first applies, goes after a few seconds, and does not come back while it still applies', async () => {
  const r = await render(<Toasts texts={['Road closures not loaded']} />);
  expect(screen.getByText('Road closures not loaded')).toBeTruthy();
  await later(TOAST_MS + 10);
  expect(screen.queryByText('Road closures not loaded')).toBeNull();
  await r.rerender(<Toasts texts={['Road closures not loaded']} />);
  await later(10);
  expect(screen.queryByText('Road closures not loaded')).toBeNull();
  // A new one shows; one that stopped applying and comes back shows again.
  await r.rerender(<Toasts texts={['Road closures not loaded', 'No road mapped within 150 m']} />);
  expect(screen.getByText('No road mapped within 150 m')).toBeTruthy();
  expect(screen.queryByText('Road closures not loaded')).toBeNull();
  await r.rerender(<Toasts texts={[]} />);
  expect(screen.queryByText('No road mapped within 150 m')).toBeNull();
  await r.rerender(<Toasts texts={['Road closures not loaded']} />);
  expect(screen.getByText('Road closures not loaded')).toBeTruthy();
});

test('no wind forecast is a toast, not a box that stays', async () => {
  await render(<WindBox f={null} busy={false} now={0} onPress={() => {}} />);
  expect(screen.getByText('No wind forecast')).toBeTruthy();
  await later(TOAST_MS + 10);
  expect(screen.queryByText('No wind forecast')).toBeNull();
  expect(screen.queryByRole('switch')).toBeNull();
});

test('once a job: a map drawn again does not say it again; another notice stays its own; a new job does', async () => {
  const r = await render(<><Toasts texts={['No wind forecast']} /><Toasts texts={['Road closures not loaded']} /></>);
  await later(TOAST_MS + 10);
  await r.rerender(<><Toasts texts={['No wind forecast']} /><Toasts texts={[]} /></>);
  await r.unmount();
  await render(<Toasts texts={['No wind forecast']} key="again" />); // back from directions
  expect(screen.queryByText('No wind forecast')).toBeNull();
  forgetToasts();
  await render(<Toasts texts={['No wind forecast']} key="next" />);
  expect(screen.getByText('No wind forecast')).toBeTruthy();
});
