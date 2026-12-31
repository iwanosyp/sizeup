// The daily background check (D56, D60): Android runs it about once a day, whether or not
// Sizeup is open, through Expo's background task package (WorkManager). It is the same check
// as when Sizeup opens: the pack list from maps.sizeup.au, and a download only on Wi-Fi
// (dailyUpdate). Nothing new leaves the phone. Never while a job is open, so a card's water
// and roads don't change under the crew. Not in the browser, where there is no such thing.
import { Platform } from 'react-native';
import { dailyUpdate } from './packStore.ts';

export const TASK = 'sizeup-daily-maps';
/** At least a day between runs; Android picks the moment. */
const DAY_MINUTES = 24 * 60;

let jobOpen = false;
/** App.tsx says when a job is open; the background check waits until it isn't. */
export const setJobOpen = (open: boolean) => { jobOpen = open; };

/** The work itself, apart from the package, so it can be tested. True when it ran. */
export async function runDaily(now = Date.now()): Promise<boolean> {
  if (jobOpen) return false;
  await dailyUpdate(now);
  return true;
}

/** At start-up, before the app shows: define the task, then ask Android to run it daily. */
export function startDaily() {
  if (Platform.OS !== 'android') return;
  /* eslint-disable @typescript-eslint/no-require-imports */
  const TaskManager = require('expo-task-manager') as typeof import('expo-task-manager');
  const Background = require('expo-background-task') as typeof import('expo-background-task');
  /* eslint-enable @typescript-eslint/no-require-imports */
  TaskManager.defineTask(TASK, async () => {
    try { await runDaily(); return Background.BackgroundTaskResult.Success; } catch { return Background.BackgroundTaskResult.Failed; }
  });
  Background.registerTaskAsync(TASK, { minimumInterval: DAY_MINUTES }).catch(() => {});
}
