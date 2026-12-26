package expo.modules.s12native

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import io.github.iwanosyp.sizeup.s12.S12Native

/** Spike S12: Expo module around the shared native code (same code as the Flutter app). */
class S12NativeModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("S12Native")
    Events("newIntent")
    // AsyncFunction runs off the JS and UI threads.
    AsyncFunction("openValhalla") { path: String -> S12Native.openValhalla(appContext.reactContext!!, path) }
    AsyncFunction("route") { json: String -> S12Native.route(json) }
    AsyncFunction("matrix") { json: String -> S12Native.matrix(json) }
    AsyncFunction("sha256") { path: String -> S12Native.sha256(path) }
    Function("launch") { S12Native.launch(appContext.currentActivity?.intent) }
    Function("memoryMb") { S12Native.memoryMb() }
    Function("device") { S12Native.device() }
    OnNewIntent { intent -> sendEvent("newIntent", S12Native.launch(intent)) }
  }
}
