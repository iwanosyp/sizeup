/// <reference types="jest" />
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking, Share } from 'react-native';
import { Feedback } from '../../src/Feedback.tsx';

test('answer, comment, email: pre-fills email to support@sizeup.au without job summary unless ticked', async () => {
  const opened: string[] = [];
  jest.spyOn(Linking, 'openURL').mockImplementation(async (u) => { opened.push(u); });
  await render(<Feedback summary={{ way: 'pasted', area: 'Drysdale', routeMetres: 4200, routeSeconds: 300, hydrants: 3 }} />);
  await fireEvent.press(screen.getByText('How did it go? (test group)'));
  await fireEvent.press(screen.getByLabelText('Was the pin in the right spot? Yes'));
  await fireEvent.press(screen.getByLabelText('The nearest hydrant Not there or not working'));
  await fireEvent.changeText(screen.getByLabelText('Anything else'), 'Hydrant at 7 Smith St was buried');
  // Unticked by default: preview hidden and no summary in email.
  expect(screen.queryByTestId('feedback-preview')).toBeNull();
  await fireEvent.press(screen.getByText('Email feedback'));
  expect(opened).toHaveLength(1);
  const body = decodeURIComponent(opened[0].split('&body=')[1]);
  expect(body).toMatch(/Was the pin in the right spot\? Yes/);
  expect(body).toMatch(/The nearest hydrant Not there or not working/);
  expect(body).toMatch(/Comment: Hydrant at \[address\] was buried/);
  expect(body).not.toMatch(/Drysdale/);
  expect(await screen.findByText('Feedback ready to send. Thank you.')).toBeTruthy();
});

test('ticking the summary checkbox shows the exact lines and includes them in the email', async () => {
  const opened: string[] = [];
  jest.spyOn(Linking, 'openURL').mockImplementation(async (u) => { opened.push(u); });
  await render(<Feedback startOpen summary={{ way: 'pasted', area: 'Drysdale', routeMetres: 4200, routeSeconds: 300, hydrants: 3 }} />);
  await fireEvent.press(screen.getByTestId('feedback-include'));
  expect(screen.getByTestId('feedback-preview')).toBeTruthy();
  expect(screen.getByText('Area: Drysdale')).toBeTruthy();
  await fireEvent.press(screen.getByText('Email feedback'));
  const body = decodeURIComponent(opened[0].split('&body=')[1]);
  expect(body).toMatch(/Area: Drysdale/);
  expect(body).toMatch(/Route: 4\.2 km, about 5 min/);
});

test('falling back to Share when mailto fails, and closing Share without sending keeps answers', async () => {
  jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no mail app'));
  jest.spyOn(Share, 'share').mockImplementation(async () => ({ action: Share.dismissedAction, activityType: undefined }));
  await render(<Feedback />);
  await fireEvent.press(screen.getByText('How did it go? (test group)'));
  await fireEvent.press(screen.getByLabelText('Did Sizeup slow you down? No'));
  await fireEvent.press(screen.getByText('Email feedback'));
  expect(screen.getByLabelText('Did Sizeup slow you down? No').props.accessibilityState.checked).toBe(true);
});
