package au.sizeup.routing

import com.valhalla.valhalla.Valhalla
import com.valhalla.valhalla.config.ValhallaConfigFactory
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Driving distances on the phone (roadmap N4, spikes S11, S12 and S16): Valhalla
 * opened on a district pack's routing tiles. One engine at a time; opening another
 * tile file closes the last.
 */
class SizeupRoutingModule : Module() {
  private var valhalla: Valhalla? = null
  private var openPath: String? = null

  override fun definition() = ModuleDefinition {
    Name("SizeupRouting")
    // AsyncFunction runs off the JS and UI threads.
    AsyncFunction("open") { tarPath: String ->
      synchronized(this@SizeupRoutingModule) {
        if (openPath != tarPath) {
          valhalla?.close()
          valhalla = Valhalla(appContext.reactContext!!, ValhallaConfigFactory.usingTileExtract(tarPath))
          openPath = tarPath
        }
      }
      true
    }
    AsyncFunction("matrix") { json: String ->
      synchronized(this@SizeupRoutingModule) { (valhalla ?: error("Routing not open")).matrixRaw(json) }
    }
    AsyncFunction("route") { json: String ->
      synchronized(this@SizeupRoutingModule) { (valhalla ?: error("Routing not open")).routeRaw(json) }
    }
    AsyncFunction("close") {
      synchronized(this@SizeupRoutingModule) { valhalla?.close(); valhalla = null; openPath = null }
    }
  }
}
