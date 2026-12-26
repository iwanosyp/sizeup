// The Geelong and Bellarine test area's files, carried in the app: copied out to the phone's
// documents once, and again when the app carries a different one. One copy at a time per
// file, so two screens asking at once don't trip over each other's half-copied file.
import { Asset } from 'expo-asset';
import { File, Paths } from 'expo-file-system';

const copying = new Map<string, Promise<File>>();

export function builtIn(name: string, mod: number): Promise<File> {
  let p = copying.get(name);
  if (!p) {
    p = copy(name, mod);
    copying.set(name, p);
    p.catch(() => {}).finally(() => copying.delete(name));
  }
  return p;
}

async function copy(name: string, mod: number): Promise<File> {
  const dest = new File(Paths.document, name);
  const asset = await Asset.fromModule(mod).downloadAsync();
  const src = new File(asset.localUri!);
  if (!dest.exists || dest.size !== src.size) {
    const tmp = new File(Paths.document, name + '.tmp');
    if (tmp.exists) tmp.delete();
    await src.copy(tmp);
    if (dest.exists) dest.delete();
    tmp.moveSync(dest);
  }
  return dest;
}
