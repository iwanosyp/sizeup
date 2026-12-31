// Stands in for the phone's GPS in screen tests. Location is not allowed unless a test says so.
type Listen = (l: unknown) => void;
export const phone = { granted: false, coarse: false, canAsk: true, asked: 0, off: false, listeners: [] as Listen[], failed: null as null | ((why: string) => void), here: null as null | { lat: number; lon: number } };
// A new phone each test: with no fix kept from the last test's map either.
export const resetPhone = () => { Object.assign(phone, { granted: false, coarse: false, canAsk: true, asked: 0, off: false, listeners: [], failed: null, here: null }); require('../src/nav/gps.ts').keepFix(null); };
const answer = () => ({ granted: phone.granted, canAskAgain: phone.canAsk, android: { accuracy: phone.coarse ? 'coarse' : 'fine' } });
export const Accuracy = { BestForNavigation: 6, Balanced: 3 };
const at = () => (phone.here ? { timestamp: Date.now(), coords: { latitude: phone.here.lat, longitude: phone.here.lon, accuracy: 30, speed: null, heading: null } } : null);
export const getLastKnownPositionAsync = async () => at();
export const getCurrentPositionAsync = async () => { const l = at(); if (!l) throw new Error('No position'); return l; };
export const getForegroundPermissionsAsync = async () => answer();
export const requestForegroundPermissionsAsync = async () => { phone.asked++; if (phone.canAsk) phone.granted = true; return answer(); };
export const watchPositionAsync = async (_o: unknown, fn: Listen, failed?: (why: string) => void) => {
  if (phone.off) throw new Error('Location services are disabled');
  phone.listeners.push(fn); phone.failed = failed ?? null;
  return { remove: () => { phone.listeners = phone.listeners.filter((x) => x !== fn); } };
};
