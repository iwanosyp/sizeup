// Driving distances on the phone: Valhalla on a district pack's routing tiles (N4).
import { requireNativeModule } from 'expo-modules-core';

type Native = {
  /** Open the tiles (a .tar path, no file://). Does nothing if already open. */
  open(tarPath: string): Promise<boolean>;
  /** A Valhalla sources_to_targets request, as JSON; the answer as JSON. */
  matrix(json: string): Promise<string>;
  /** A Valhalla route request, as JSON; the answer as JSON. Throws when there is no way. */
  route(json: string): Promise<string>;
  close(): Promise<void>;
};

export default requireNativeModule<Native>('SizeupRouting');
