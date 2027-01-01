// Unit tests for Stage 5 Android widgets snapshot builders (B42, B43, B44; D126).
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildActiveJobWidget,
  buildConditionsWidget,
  buildDeploymentWidget,
  buildNearbyWidget,
  buildNearestWaterWidget,
  FORECAST_STALE_MS,
  NEARBY_STALE_MS,
  parseWidgetAction,
  snapshotJson,
  widgetActionUrl,
} from '../src/widgets.ts';
import type { Forecast, Hour } from '../src/weather.ts';

const hr = (t: number, speed: number, dir: number, gust: number | null = speed + 15): Hour => ({
  t, speed, gust, dir, temp: 28, rh: 22,
});

test('B42: parseWidgetAction parses valid widget deep links and rejects others', () => {
  assert.equal(parseWidgetAction(widgetActionUrl('paste')), 'paste');
  assert.equal(parseWidgetAction(widgetActionUrl('mark')), 'mark');
  assert.equal(parseWidgetAction('sizeup://widget/map?x=1'), 'map');
  assert.equal(parseWidgetAction('sizeup://widget/unknown'), null);
  assert.equal(parseWidgetAction('geo:-38.2,144.6'), null);
});

test('B42: buildNearbyWidget hides counts once older than 15 minutes and keeps VicEmergency footer', () => {
  const now = Date.UTC(2027, 0, 1, 6, 0, 0);
  const area = { lat: -38.17, lon: 144.57 };
  const warnings = {
    fetched: now - 5 * 60_000,
    items: [
      { id: 'w1', level: 'Watch and Act', what: 'Bushfire', at: { lat: -38.18, lon: 144.58 } },
    ],
  } as any;
  const incidents = {
    fetched: now - 4 * 60_000,
    items: [
      { id: 'i1', type: 'Grass fire', lat: -38.19, lon: 144.59 },
      { id: 'i2', type: 'Structure fire', lat: -36.0, lon: 145.0 }, // > 30 km away
    ],
  } as any;

  const fresh = buildNearbyWidget(warnings, incidents, area, now);
  assert.ok(fresh);
  assert.equal(fresh.stale, false);
  assert.equal(fresh.warnings, 1);
  assert.equal(fresh.incidents, 1);
  assert.equal(fresh.topTitle, 'Watch and Act: Bushfire');
  assert.equal(fresh.footer, 'For warnings, check VicEmergency.');

  // A list that hasn't loaded, or no place, never reads as none nearby. The older list sets the age.
  assert.equal(buildNearbyWidget(null, incidents, area, now), null);
  assert.equal(buildNearbyWidget(warnings, null, area, now), null);
  assert.equal(buildNearbyWidget(warnings, incidents, null, now), null);
  assert.equal(fresh.fetchedAt, now - 5 * 60_000);

  const stale = buildNearbyWidget(warnings, incidents, area, now + NEARBY_STALE_MS + 60_000);
  assert.ok(stale);
  assert.equal(stale.stale, true);
  assert.equal(stale.warnings, 0);
  assert.equal(stale.incidents, 0);
  assert.match(stale.staleText ?? '', /Not updated for \d+ min\. Tap to check\./);
  assert.equal(stale.footer, 'For warnings, check VicEmergency.');
});

test('B43: buildConditionsWidget formats wind, change and marks stale after 3 hours', () => {
  const base = Date.UTC(2027, 0, 1, 4, 0, 0);
  const forecast: Forecast = {
    area: { lat: -38.2, lon: 144.6 },
    fetchedAt: base,
    now: hr(base, 25, 315, 42),
    hours: [
      hr(base + 3600_000, 26, 320, 42),
      hr(base + 2 * 3600_000, 35, 225, 55),
      hr(base + 3 * 3600_000, 34, 220, 52),
    ],
  };

  const fresh = buildConditionsWidget(forecast, 'Drysdale', base + 10 * 60_000);
  assert.ok(fresh);
  assert.equal(fresh.stale, false);
  assert.equal(fresh.areaName, 'Drysdale');
  assert.equal(fresh.wind, 'NW 25 km/h, gusts 42');
  assert.equal(fresh.air, '28°C, 22%');
  assert.match(fresh.change ?? '', /Wind change to SW /);
  assert.ok((fresh.changeEnds ?? 0) > base);
  assert.equal(fresh.source, 'Open-Meteo');

  const stale = buildConditionsWidget(forecast, 'Drysdale', base + FORECAST_STALE_MS + 60_000);
  assert.ok(stale);
  assert.equal(stale.stale, true);
});

test('B44: buildDeploymentWidget and buildNearestWaterWidget keep hydrants and Unverified water separate', () => {
  const base = Date.UTC(2027, 0, 1, 4, 0, 0);
  const dep = buildDeploymentWidget(
    { v: 1, started: base - 75 * 60_000, brief: { team: 'Bellarine ST' }, marks: [{ id: 'm1' } as any, { id: 'm2' } as any], notes: [], water: [], gone: [] } as any,
    null,
    base,
  );
  assert.ok(dep);
  assert.equal(dep.name, 'Bellarine ST');
  assert.equal(dep.startedAt, base - 75 * 60_000);
  assert.equal(dep.marks, 2);

  const idleWater = buildNearestWaterWidget(false, null);
  assert.equal(idleWater.jobActive, false);
  assert.equal(idleWater.hydrants.length, 0);

  const activeWater = buildNearestWaterWidget(true, {
    hydrants: [{ kind: 'hydrant', road: { metres: 180, seconds: 25 }, line: 150 }],
    mapped: [{ kind: 'dam', line: 420, road: null }],
  } as any);
  assert.equal(activeWater.jobActive, true);
  assert.equal(activeWater.hydrants[0].label, 'Hydrant 1');
  assert.equal(activeWater.unverified[0].label, 'Unverified dam');

  const jobCard = buildActiveJobWidget('12 High St, Drysdale', {
    lost: false,
    progress: { arrived: false, offRoute: false, secsLeft: 300, metresLeft: 3200 },
    step: { turn: 'right', street: 'Jetty Rd', at: 400 },
  }, {
    hydrants: [{ kind: 'hydrant', road: { metres: 120, seconds: 15 }, line: 100 }],
    mapped: [],
  } as any, 'Road closed ahead', base);
  assert.ok(jobCard);
  assert.equal(jobCard.destination, '12 High St, Drysdale');
  assert.ok(!('nextTurn' in jobCard)); // frozen once Sizeup leaves the screen
  assert.match(jobCard.eta ?? '', /^Arrive about /);
  assert.equal(jobCard.at, base);
  assert.match(jobCard.nearestHydrant ?? '', /Hydrant /);
  assert.equal(jobCard.hazard, 'Road closed ahead');
});

test('a missing detail is left out of what the widgets read, never written as null', () => {
  const job = buildActiveJobWidget('12 High St, Drysdale', null, null, null, 0);
  const json = snapshotJson({ updatedAt: 1, look: 'night', quickLaunch: { deploymentActive: false, deploymentName: null }, activeJob: job, nearby: null, conditions: null, deployment: null, nearestWater: { jobActive: false, hydrants: [], unverified: [] } });
  assert.ok(!json.includes('null'), json);
  assert.equal(JSON.parse(json).activeJob.destination, '12 High St, Drysdale');
});
