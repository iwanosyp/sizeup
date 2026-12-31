package au.sizeup.crash

import android.content.Context
import java.io.File
import org.json.JSONArray
import org.json.JSONObject

/**
 * Notes a crash as Sizeup closes, for the report sent the next time it opens (B17, `docs/crash-alerts.md` (not in the public copy)).
 * Only the kind of error and the names of the code it stopped in. Never the error's own message: that
 * can hold what was typed or shared (G5).
 */
object CrashNotes {
  private const val MOST_FRAMES = 30
  private fun file(context: Context) = File(context.filesDir, "crash-android.json")

  fun install(context: Context) {
    val app = context.applicationContext
    val before = Thread.getDefaultUncaughtExceptionHandler()
    Thread.setDefaultUncaughtExceptionHandler { thread, error ->
      // Nothing here may stop Android closing the app as it always would.
      try { file(app).writeText(describe(error).toString()) } catch (_: Throwable) {}
      before?.uncaughtException(thread, error)
    }
  }

  /** The error that started it: React Native wraps the real one in others that say little. */
  private fun describe(error: Throwable): JSONObject {
    var root = error
    var deep = 0
    while (deep++ < 10) root = root.cause ?: break
    val frames = JSONArray()
    root.stackTrace.take(MOST_FRAMES).forEach { frames.put("${it.className}.${it.methodName} ${it.fileName ?: "-"}:${maxOf(it.lineNumber, 0)}") }
    return JSONObject().put("at", System.currentTimeMillis()).put("kind", "android").put("name", root.javaClass.name).put("frames", frames)
  }

  /** The note, once: deleted as it is read. */
  fun take(context: Context): Map<String, Any>? {
    val f = file(context)
    if (!f.exists()) return null
    return try {
      val o = JSONObject(f.readText())
      val frames = o.getJSONArray("frames")
      mapOf("at" to o.getLong("at").toDouble(), "kind" to o.getString("kind"), "name" to o.getString("name"),
          "frames" to List(frames.length()) { frames.getString(it) })
    } catch (_: Exception) { null } finally { f.delete() }
  }
}
