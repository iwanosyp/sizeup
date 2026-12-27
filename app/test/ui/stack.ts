// Presses a button by its accessibility label, opening the map's stack first if that is where
// it is (D23), or the Menu, on a job's strip (D46) or the address screen (D24).
import { fireEvent, screen } from '@testing-library/react-native';

export async function press(label: string | RegExp) {
  let el = screen.queryAllByLabelText(label)[0];
  if (!el) {
    const open = screen.queryAllByLabelText('Map layers')[0];
    if (open) { await fireEvent.press(open); el = screen.queryAllByLabelText(label)[0]; }
  }
  if (!el) {
    const menu = screen.queryAllByLabelText('Menu')[0];
    if (menu) { if (screen.queryByLabelText('Close')) await fireEvent.press(screen.getByLabelText('Close')); await fireEvent.press(menu); el = screen.queryAllByLabelText(label)[0]; }
  }
  if (!el) throw new Error(`Nothing labelled ${label}`);
  await fireEvent.press(el);
}
