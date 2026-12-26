/// <reference types="jest" />
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Share } from 'react-native';
import { Feedback } from '../../src/Feedback.tsx';

test('answer, comment, share: the shared text has the answers and nothing else', async () => {
  const shared: string[] = [];
  jest.spyOn(Share, 'share').mockImplementation(async (c) => { shared.push((c as { message: string }).message); return { action: Share.sharedAction, activityType: undefined }; });
  await render(<Feedback />);
  await fireEvent.press(screen.getByText('How did it go? (test group)'));
  await fireEvent.press(screen.getByLabelText('Was the point on the job? Yes'));
  await fireEvent.press(screen.getByLabelText('The nearest hydrant Not there or not working'));
  await fireEvent.changeText(screen.getByLabelText('Anything else'), 'Hydrant at 7 Smith St was buried');
  await fireEvent.press(screen.getByText('Share feedback'));
  expect(shared).toHaveLength(1);
  expect(shared[0]).toMatch(/Was the point on the job\? Yes/);
  expect(shared[0]).toMatch(/The nearest hydrant Not there or not working/);
  expect(shared[0]).toMatch(/Comment: Hydrant at \[address\] was buried/);
  expect(await screen.findByText('Feedback shared. Thank you.')).toBeTruthy();
});

test('closing the share sheet without sending keeps the answers', async () => {
  jest.spyOn(Share, 'share').mockImplementation(async () => ({ action: Share.dismissedAction, activityType: undefined }));
  await render(<Feedback />);
  await fireEvent.press(screen.getByText('How did it go? (test group)'));
  await fireEvent.press(screen.getByLabelText('Did Sizeup slow you down? No'));
  await fireEvent.press(screen.getByText('Share feedback'));
  expect(screen.getByLabelText('Did Sizeup slow you down? No').props.accessibilityState.checked).toBe(true);
});
