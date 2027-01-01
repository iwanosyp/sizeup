// Local notifications for active directions (B38) and deployment wind changes (B39).
import { requireOptionalNativeModule } from 'expo-modules-core';

type Native = {
  requestPermission(): Promise<boolean>;
  showDirections(title: string, body: string): void;
  clearDirections(): void;
  showWindChange(title: string, body: string): void;
  scheduleWindChange(delayMs: number, title: string, body: string): void;
  clearWindChange(): void;
};

const native = requireOptionalNativeModule<Native>('SizeupNotify');

export const requestNotifyPermission = async (): Promise<boolean> => {
  if (!native) return false;
  try { return await native.requestPermission(); } catch { return false; }
};

export const showDirectionsNotice = (title: string, body: string): void => {
  try { native?.showDirections(title, body); } catch {}
};

export const clearDirectionsNotice = (): void => {
  try { native?.clearDirections(); } catch {}
};

export const showWindChangeNotice = (title: string, body: string): void => {
  try { native?.showWindChange(title, body); } catch {}
};

export const scheduleWindChangeNotice = (delayMs: number, title: string, body: string): void => {
  try { native?.scheduleWindChange(Math.max(0, Math.round(delayMs)), title, body); } catch {}
};

export const clearWindChangeNotice = (): void => {
  try { native?.clearWindChange(); } catch {}
};
