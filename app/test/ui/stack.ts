// Presses a button by its accessibility label, opening the map's stack first if that is where
// it is (D23), or the address screen's Menu (D24).
import { fireEvent, screen } from '@testing-library/react-native';

export async function press(label: string | RegExp) {
  let el = screen.queryAllByLabelText(label)[0];
  if (!el) {
    const open = screen.queryAllByLabelText('Map actions')[0];
    if (open) { await fireEvent.press(open); el = screen.queryAllByLabelText(label)[0]; }
  }
  if (!el) {
    // The address screen keeps Offline maps, Settings and Sources in its Menu (D24).
    const menu = screen.queryAllByLabelText('Menu')[0];
    if (menu) { await fireEvent.press(menu); el = screen.queryAllByLabelText(label)[0]; }
  }
  if (!el) throw new Error(`Nothing labelled ${label}`);
  await fireEvent.press(el);
}
