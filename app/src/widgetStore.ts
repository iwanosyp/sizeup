// Aggregates the live widget snapshot across screens and pushes JSON updates to Android home screen widgets (B42-B44).
import { pushWidgetSnapshot } from '../modules/sizeup-widgets';
import { snapshotJson } from './widgets.ts';
import type {
  ActiveJobWidget,
  ConditionsWidget,
  DeploymentWidget,
  NearbyWidget,
  NearestWaterWidget,
  QuickLaunchWidget,
  WidgetSnapshot,
} from './widgets.ts';

let state: WidgetSnapshot = {
  updatedAt: 0,
  look: 'night',
  quickLaunch: { deploymentActive: false, deploymentName: null },
  activeJob: null,
  nearby: null,
  conditions: null,
  deployment: null,
  nearestWater: { jobActive: false, hydrants: [], unverified: [] },
};

let lastSent = '';

function flush() {
  const body = JSON.stringify({ ...state, updatedAt: 0 });
  if (body === lastSent) return;
  lastSent = body;
  state = { ...state, updatedAt: Date.now() };
  pushWidgetSnapshot(snapshotJson(state));
}

export function setWidgetLook(look: 'night' | 'day') {
  state = { ...state, look };
  flush();
}

export function setWidgetQuickLaunch(quickLaunch: QuickLaunchWidget) {
  state = { ...state, quickLaunch };
  flush();
}

export function setWidgetActiveJob(activeJob: ActiveJobWidget | null) {
  state = { ...state, activeJob };
  flush();
}

export function setWidgetNearby(nearby: NearbyWidget | null) {
  state = { ...state, nearby };
  flush();
}

export function setWidgetConditions(conditions: ConditionsWidget | null) {
  state = { ...state, conditions };
  flush();
}

export function setWidgetDeployment(deployment: DeploymentWidget | null) {
  state = { ...state, deployment };
  flush();
}

export function setWidgetNearestWater(nearestWater: NearestWaterWidget) {
  state = { ...state, nearestWater };
  flush();
}
