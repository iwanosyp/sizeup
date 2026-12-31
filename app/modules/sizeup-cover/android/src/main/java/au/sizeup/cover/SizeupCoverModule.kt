package au.sizeup.cover

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * The colour of a map before its first picture. MapLibre reads it from the activity's theme as each map
 * is made, and takes the cover off itself, so this never hides a map that is ready.
 */
class SizeupCoverModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SizeupCover")

    Function("set") { day: Boolean ->
      appContext.currentActivity?.theme?.applyStyle(if (day) R.style.SizeupCoverDay else R.style.SizeupCoverNight, true)
      Unit
    }
  }
}
