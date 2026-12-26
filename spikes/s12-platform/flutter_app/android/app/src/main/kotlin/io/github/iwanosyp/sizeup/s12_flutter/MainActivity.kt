package io.github.iwanosyp.sizeup.s12_flutter

import android.content.Intent
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import io.github.iwanosyp.sizeup.s12.S12Native
import java.util.concurrent.Executors

class MainActivity : FlutterActivity() {
  private val worker = Executors.newSingleThreadExecutor()
  private var channel: MethodChannel? = null

  override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
    super.configureFlutterEngine(flutterEngine)
    val ch = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "s12")
    channel = ch
    ch.setMethodCallHandler { call, result ->
      // Valhalla and hashing run off the UI thread; results go back on it.
      fun bg(block: () -> Any?) = worker.execute {
        try { val v = block(); runOnUiThread { result.success(v) } }
        catch (e: Throwable) { runOnUiThread { result.error("s12", e.toString(), null) } }
      }
      when (call.method) {
        "openValhalla" -> bg { S12Native.openValhalla(this, call.arguments as String) }
        "route" -> bg { S12Native.route(call.arguments as String) }
        "matrix" -> bg { S12Native.matrix(call.arguments as String) }
        "sha256" -> bg { S12Native.sha256(call.arguments as String) }
        "launch" -> result.success(S12Native.launch(intent))
        "memoryMb" -> result.success(S12Native.memoryMb())
        "device" -> result.success(S12Native.device())
        else -> result.notImplemented()
      }
    }
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
    channel?.invokeMethod("newIntent", S12Native.launch(intent))
  }
}
