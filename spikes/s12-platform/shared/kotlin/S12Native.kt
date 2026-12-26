package io.github.iwanosyp.sizeup.s12

import android.app.Activity
import android.content.Context
import android.content.Intent
import com.valhalla.valhalla.Valhalla
import com.valhalla.valhalla.config.ValhallaConfigFactory
import java.io.File
import java.security.MessageDigest

/**
 * Spike S12: the native Android part both test apps share (Flutter calls it
 * through a MethodChannel, React Native through an Expo module), so the two
 * apps differ only in their framework code.
 */
object S12Native {
  private var valhalla: Valhalla? = null

  /** Opens Valhalla on a tile tar in app storage. Returns milliseconds taken. */
  fun openValhalla(context: Context, tarPath: String): Double {
    val t = System.nanoTime()
    valhalla?.close()
    valhalla = Valhalla(context, ValhallaConfigFactory.usingTileExtract(tarPath))
    return (System.nanoTime() - t) / 1e6
  }

  fun route(json: String): String = valhalla?.routeRaw(json) ?: error("Valhalla not open")

  fun matrix(json: String): String = valhalla?.matrixRaw(json) ?: error("Valhalla not open")

  /** How the app was opened: action, data URI (geo: links) and shared text. */
  fun launch(intent: Intent?): Map<String, String?> = mapOf(
      "action" to intent?.action,
      "data" to intent?.dataString,
      "text" to intent?.getStringExtra(Intent.EXTRA_TEXT),
  )

  fun sha256(path: String): String {
    val md = MessageDigest.getInstance("SHA-256")
    File(path).inputStream().use { s ->
      val buf = ByteArray(1 shl 16)
      while (true) { val n = s.read(buf); if (n < 0) break; md.update(buf, 0, n) }
    }
    return md.digest().joinToString("") { "%02x".format(it) }
  }

  /** Used memory of this process, in MB (Java heap plus native). */
  fun memoryMb(): Double {
    val info = android.os.Debug.MemoryInfo()
    android.os.Debug.getMemoryInfo(info)
    return info.totalPss / 1024.0
  }

  fun device(): String = "${android.os.Build.MANUFACTURER} ${android.os.Build.MODEL}, Android ${android.os.Build.VERSION.RELEASE}"

  @Suppress("unused") fun activityName(a: Activity) = a.localClassName
}
