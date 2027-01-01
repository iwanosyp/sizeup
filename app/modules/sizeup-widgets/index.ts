// Bridge to Android home screen widgets (B42, B43, B44; D126).
import { requireOptionalNativeModule } from 'expo-modules-core';

type Native = {
  updateSnapshot(json: string): void;
  clearSnapshot(): void;
};

const native = requireOptionalNativeModule<Native>('SizeupWidgets');

export const pushWidgetSnapshot = (json: string): void => {
  try { native?.updateSnapshot(json); } catch {}
};

export const clearWidgetSnapshot = (): void => {
  try { native?.clearSnapshot(); } catch {}
};
