// Where each thing comes from, kept in one place so Sources and about and sizeup.au (site/) say the same.

/** Every source, with its licence; with a job open, the date of what is on the screen too. */
export const SOURCES: [string, string][] = [
  ['Map', 'OpenStreetMap contributors, via Protomaps (ODbL). In each district pack, with the date it was built.'],
  ['Addresses, water points and roads', 'Vicmap Address, Vicmap Hydro and Vicmap Transport, © State of Victoria (CC BY 4.0). In each district pack, with the date it was built. Hydrants are as the water corporations listed them, with the date they were checked.'],
  ['Contours and tracks', 'Vicmap Elevation (10 or 20 m apart, and 1 m in a few places) and Vicmap Transport, © State of Victoria (CC BY 4.0). In each district pack, with the date it was built.'],
  ['Directions and driving distances', 'Worked out on this phone by Valhalla from Vicmap roads and DTP speed zones (CC BY 4.0).'],
  ['Weather', 'Open-Meteo.com (CC BY 4.0), with the time of the forecast.'],
  ['Road closures', 'Department of Transport and Planning, Unplanned Disruptions - Road (CC BY 4.0), with how long ago they were updated.'],
  ['Satellite hotspots', 'DEA Hotspots, Geoscience Australia (CC BY 4.0), with the satellite and how old each one is. Estimates, not fire areas or warnings.'],
  ['CFA incidents', 'CFA incidents feed, © Country Fire Authority, CC BY 4.0, data.emergency.vic.gov.au, with CFA\'s own words and time, for the maps and fires near the route. Points only, not fire areas.'],
];
