package au.sizeup.crash

import android.app.ActivityManager
import android.app.ApplicationExitInfo
import android.content.Context
import android.os.Build
import androidx.annotation.RequiresApi
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Hands over what was noted when Sizeup last closed by itself (B17). */
class SizeupCrashModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SizeupCrash")

    Function("take") {
      val context = appContext.reactContext?.applicationContext
      val notes = mutableListOf<Map<String, Any>>()
      if (context != null) {
        CrashNotes.take(context)?.let { notes.add(it) }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) notes.addAll(exits(context))
      }
      mapOf("device" to Build.MODEL, "os" to Build.VERSION.RELEASE, "notes" to notes)
    }
  }

  /**
   * What only Android knows (11 and later): a fault in the map's or directions' own machine code, or
   * Sizeup not answering until it was closed. Android says which, not where in the code.
   */
  @RequiresApi(Build.VERSION_CODES.R)
  private fun exits(context: Context): List<Map<String, Any>> = try {
    val kept = context.getSharedPreferences("sizeup-crash", Context.MODE_PRIVATE)
    val last = kept.getLong("seen", -1L)
    val all = (context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager).getHistoricalProcessExitReasons(null, 0, 10)
    kept.edit().putLong("seen", maxOf(last, all.maxOfOrNull { it.timestamp } ?: 0L)).apply()
    // The first look only marks the place: anything before it was before Sizeup said it reports crashes.
    if (last < 0) emptyList() else all.filter { it.timestamp > last }.mapNotNull {
      val name = when (it.reason) {
        ApplicationExitInfo.REASON_CRASH_NATIVE -> "MachineCode"
        ApplicationExitInfo.REASON_ANR -> "NotAnswering"
        else -> null
      }
      name?.let { n -> mapOf("at" to it.timestamp.toDouble(), "kind" to "closed", "name" to n, "frames" to emptyList<String>()) }
    }
  } catch (_: Exception) { emptyList() }
}
