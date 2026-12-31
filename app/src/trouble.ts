// What a screen says when something on the phone won't open (W15, W16, W20): what failed, then
// what to do. Never the phone's own error: it means nothing to the crew, and it could hold what
// they typed, so it isn't logged either (G5).
/**
 * The district has to be removed first: Offline maps offers no download for one that is already
 * the newest version.
 */
const AGAIN = 'Close Sizeup and open it again. If that fails, get on Wi-Fi, remove the district in Offline maps and download it again.';
export const NO_MAP_OPENS = `Couldn't open the offline map. ${AGAIN}`;
export const NO_WATER_OPENS = `Couldn't open the hydrants and water on this phone. ${AGAIN}`;
export const NO_ROADS_OPEN = `Couldn't open the road data on this phone. ${AGAIN}`;
export const NO_LIMITS_OPEN = "Couldn't open the height and load limits and fords for the map. Close Sizeup and open it again.";
export const NO_ADDRESSES_OPEN = "Couldn't open the addresses on this phone. Pick the place on the map, or close Sizeup and open it again.";
/** No district is on the phone yet: the app carries none of its own (D119). */
export class NoMaps extends Error {}
export const NO_MAPS_YET = 'No offline maps on this phone yet, so addresses can\'t be found. Download your district in Offline maps, or pick the place on the map.';
