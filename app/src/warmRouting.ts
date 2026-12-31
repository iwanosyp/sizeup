// In the browser the routing engine is a 6 MB download of its own, so it starts as Sizeup opens and
// directions don't wait for it after the tap (speed plan step 5). On a phone it is in the app.
import { Platform } from 'react-native';
import Routing from '../modules/sizeup-routing';

export function warmRouting() {
  if (Platform.OS === 'web') (Routing as { warm?: () => void }).warm?.();
}
