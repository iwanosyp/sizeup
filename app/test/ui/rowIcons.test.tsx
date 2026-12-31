// The row icons and the two flames (D95, U6, U7 and U12).
import { render, screen } from '@testing-library/react-native';
import { MarkGlyph } from '../../src/MarkTag.tsx';
import { Menu } from '../../src/Pages.tsx';
import { wayIcon } from '../../src/glance.ts';

jest.mock('@maplibre/maplibre-react-native', () => ({}));

test('fire front and fire flank are told apart without their words; no other mark has lines', async () => {
  await render(<><MarkGlyph kind="front" color="#fff" /><MarkGlyph kind="flank" color="#fff" /><MarkGlyph kind="gate" color="#fff" /></>);
  const all = screen.getAllByTestId(/^lines-/, { includeHiddenElements: true });
  expect(all.map((e) => e.props.testID)).toEqual(['lines-front', 'lines-flank']);
  expect(all[0].props.d).not.toEqual(all[1].props.d);
});

test('the menu: every page has an icon, and Finish job is a button on its own that still says it asks', async () => {
  await render(<Menu onOpen={() => {}} onPin={() => {}} onFinish={() => {}} />);
  for (const i of ['warning', 'pin', 'down', 'gear', 'info', 'tick']) expect(screen.getByTestId(`icon-${i}`, { includeHiddenElements: true })).toBeTruthy();
  expect(screen.getByLabelText('Finish job. Asks first')).toBeTruthy();
});

test('On the way takes its icon from what its big line is about', () => {
  expect(wayIcon('Road closed in 500 m')).toBe('closed');
  expect(wayIcon('Grass fire in 750 m, 450 m off the road')).toBe('flame');
  expect(wayIcon('Height limit 2.7 m in 1 km')).toBe('road');
});
