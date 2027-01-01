package au.sizeup.widgets

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Receives widget JSON snapshots from JS and refreshes all Sizeup Android home screen widgets (B42-B44). */
class SizeupWidgetsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SizeupWidgets")

    Function("updateSnapshot") { json: String ->
      val ctx = appContext.reactContext ?: return@Function Unit
      WidgetHelper.save(ctx, json)
    }

    OnActivityDestroys {
      appContext.reactContext?.let { WidgetHelper.endJob(it) }
    }

    Function("clearSnapshot") {
      val ctx = appContext.reactContext ?: return@Function Unit
      WidgetHelper.save(ctx, null)
    }
  }
}
