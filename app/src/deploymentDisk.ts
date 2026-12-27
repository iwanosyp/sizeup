// The phone's disk for deploymentStore.ts: the app's own documents folder, which Android backup
// leaves alone (backup is off for the app, D25). In the browser build this is IndexedDB (web/fileSystem.ts).
import { File, Paths } from 'expo-file-system';
import { deploymentStore, type Disk } from './deploymentStore.ts';
import { pastStore } from './pastStore.ts';

const at = (name: string) => new File(Paths.document, name);

export const phoneDisk: Disk = {
  async read(name) { const f = at(name); return f.exists ? f.text() : null; },
  async write(name, text) { const f = at(name); if (f.exists) f.delete(); await f.write(text); },
  async move(from, to) {
    const f = at(from), t = at(to);
    if (!f.exists) return;
    if (t.exists) t.delete();
    f.moveSync(t);
  },
  async list() { return Paths.document.list().map((f) => f.name); },
  async remove(name) { const f = at(name); if (f.exists) f.delete(); },
};

export const deployments = deploymentStore(phoneDisk);
/** Finished ones (N24): one file each, beside the open one's. */
export const pasts = pastStore(phoneDisk, deployments);
