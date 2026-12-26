package au.sizeup.intent

import android.content.Intent
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Hands the app the geo: link or shared text that opened it, once. */
class SizeupIntentModule : Module() {
  private var taken = false

  private fun describe(intent: Intent?): Map<String, String?>? {
    if (intent == null) return null
    val action = intent.action
    if (action != Intent.ACTION_VIEW && action != Intent.ACTION_SEND) return null
    return mapOf(
        "action" to action,
        "data" to intent.dataString,
        "text" to intent.getStringExtra(Intent.EXTRA_TEXT),
    )
  }

  override fun definition() = ModuleDefinition {
    Name("SizeupIntent")
    Events("newIntent")

    Function("takeLaunch") {
      if (taken) return@Function null
      taken = true
      val intent = appContext.currentActivity?.intent ?: return@Function null
      // Reopened from recent apps: Android hands back the old intent, which is not a new job.
      if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return@Function null
      describe(intent)
    }

    OnNewIntent { intent ->
      describe(intent)?.let { sendEvent("newIntent", it) }
    }
  }
}
