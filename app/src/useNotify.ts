// React hooks wiring B38 (active directions notification) and B39 (deployment wind-change notification)
// to modules/sizeup-notify. Notification permission is requested lazily only when needed, never on first launch.
import { useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import {
  clearDirectionsNotice,
  clearWindChangeNotice,
  requestNotifyPermission,
  scheduleWindChangeNotice,
  showDirectionsNotice,
  showWindChangeNotice,
} from '../modules/sizeup-notify';
import type { Drive } from './nav/useDrive.ts';
import { directionsNotice, windChangeNotice } from './notify.ts';
import type { Forecast } from './weather.ts';

let askedPermission = false;
let grantedPermission = false;

async function ensurePermission(): Promise<boolean> {
  if (grantedPermission) return true;
  if (askedPermission) return false;
  askedPermission = true;
  grantedPermission = await requestNotifyPermission();
  return grantedPermission;
}

/** Keeps a quiet ongoing notification while turn-by-turn directions are active (B38). */
export function useDirectionsNotice(active: boolean, destination: string, drive: Drive, now: number) {
  const last = useRef<string | null>(null);
  const notice = active ? directionsNotice(destination, drive, now) : null;
  const sig = notice ? `${notice.title}\n${notice.body}` : null;

  useEffect(() => {
    if (!notice || !sig) {
      if (last.current !== null) {
        last.current = null;
        clearDirectionsNotice();
      }
      return;
    }
    if (last.current === sig) return;
    let cancelled = false;
    void ensurePermission().then((ok) => {
      if (cancelled || !ok) return;
      last.current = sig;
      showDirectionsNotice(notice.title, notice.body);
    });
    return () => { cancelled = true; };
  }, [sig, notice?.title, notice?.body]);

  useEffect(() => () => {
    if (last.current !== null) {
      last.current = null;
      clearDirectionsNotice();
    }
  }, []);
}

/**
 * Fires a one-shot local notification ahead of a forecast wind change while a deployment is open
 * and Sizeup is in the background (B39). Deduplicates per change window so the same change never notifies twice.
 */
export function useDeploymentWindNotice(active: boolean, forecast: Forecast | null, now: number) {
  const [appState, setAppState] = useState<AppStateStatus>((AppState.currentState as AppStateStatus) || 'active');
  const notified = useRef(new Set<string>());
  const scheduled = useRef<string | null>(null);

  useEffect(() => {
    const sub = AppState.addEventListener('change', setAppState);
    return () => sub.remove();
  }, []);

  // Reset deduplication and cancel any scheduled/shown alert when the deployment ends.
  useEffect(() => {
    if (active) return;
    notified.current.clear();
    scheduled.current = null;
    clearWindChangeNotice();
  }, [active]);

  useEffect(() => {
    if (!active) return;
    const notice = windChangeNotice(forecast, now);
    if (!notice) {
      if (scheduled.current) {
        scheduled.current = null;
        clearWindChangeNotice();
      }
      return;
    }

    // Request permission lazily when a deployment has an upcoming forecast wind change.
    if (appState === 'active') {
      void ensurePermission();
      if (scheduled.current) {
        scheduled.current = null;
        clearWindChangeNotice();
      }
      return;
    }

    // Sizeup is in the background with an open deployment.
    if (notified.current.has(notice.key)) return;
    let cancelled = false;
    void ensurePermission().then((ok) => {
      if (cancelled || !ok) return;
      if (notice.delayMs <= 0) {
        notified.current.add(notice.key);
        scheduled.current = null;
        showWindChangeNotice(notice.title, notice.body);
      } else if (scheduled.current !== notice.key) {
        scheduled.current = notice.key;
        scheduleWindChangeNotice(notice.delayMs, notice.title, notice.body);
      }
    });
    return () => { cancelled = true; };
  }, [active, appState, forecast, now]);

  useEffect(() => () => {
    scheduled.current = null;
    clearWindChangeNotice();
  }, []);
}
