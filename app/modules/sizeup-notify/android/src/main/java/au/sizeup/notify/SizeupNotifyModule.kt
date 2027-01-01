package au.sizeup.notify

import android.Manifest
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.SystemClock
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Local notifications for active directions (B38) and deployment wind changes (B39). */
class SizeupNotifyModule : Module() {
  private fun context(): Context? = appContext.reactContext

  private fun alarmIntent(context: Context, title: String?, body: String?): PendingIntent {
    val intent = Intent(context, WindChangeReceiver::class.java)
    if (title != null) intent.putExtra(WindChangeReceiver.EXTRA_TITLE, title)
    if (body != null) intent.putExtra(WindChangeReceiver.EXTRA_BODY, body)
    return PendingIntent.getBroadcast(
        context,
        WindChangeReceiver.ALARM_REQ,
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  override fun definition() = ModuleDefinition {
    Name("SizeupNotify")

    AsyncFunction("requestPermission") { promise: Promise ->
      val ctx = context()
      if (ctx == null) {
        promise.resolve(false)
        return@AsyncFunction
      }
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
        promise.resolve(WindChangeReceiver.canPost(ctx))
        return@AsyncFunction
      }
      if (ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) {
        promise.resolve(true)
        return@AsyncFunction
      }
      val perms = appContext.permissions
      if (perms == null) {
        promise.resolve(false)
        return@AsyncFunction
      }
      perms.askForPermissions(
          { results ->
            val granted = results[Manifest.permission.POST_NOTIFICATIONS]?.status ==
                expo.modules.interfaces.permissions.PermissionsStatus.GRANTED
            promise.resolve(granted)
          },
          Manifest.permission.POST_NOTIFICATIONS,
      )
    }

    Function("showDirections") { title: String, body: String ->
      val ctx = context() ?: return@Function Unit
      if (!WindChangeReceiver.canPost(ctx)) return@Function Unit
      val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return@Function Unit
      WindChangeReceiver.ensureChannel(nm, WindChangeReceiver.CHANNEL_DIRECTIONS, "Directions", NotificationManager.IMPORTANCE_LOW)
      val builder = Notification.Builder(ctx, WindChangeReceiver.CHANNEL_DIRECTIONS)
          .setSmallIcon(ctx.applicationInfo.icon)
          .setContentTitle(title)
          .setContentText(body)
          .setOngoing(true)
          .setOnlyAlertOnce(true)
          .setCategory(Notification.CATEGORY_NAVIGATION)
      WindChangeReceiver.launchPendingIntent(ctx, WindChangeReceiver.ID_DIRECTIONS)?.let { builder.setContentIntent(it) }
      nm.notify(WindChangeReceiver.ID_DIRECTIONS, builder.build())
    }

    Function("clearDirections") {
      val ctx = context() ?: return@Function Unit
      val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return@Function Unit
      nm.cancel(WindChangeReceiver.ID_DIRECTIONS)
    }

    Function("showWindChange") { title: String, body: String ->
      val ctx = context() ?: return@Function Unit
      WindChangeReceiver.postWindChange(ctx, title, body)
    }

    Function("scheduleWindChange") { delayMs: Double, title: String, body: String ->
      val ctx = context() ?: return@Function Unit
      if (!WindChangeReceiver.canPost(ctx)) return@Function Unit
      val am = ctx.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return@Function Unit
      val triggerAt = SystemClock.elapsedRealtime() + delayMs.toLong().coerceAtLeast(0L)
      am.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAt, alarmIntent(ctx, title, body))
    }

    Function("clearWindChange") {
      val ctx = context() ?: return@Function Unit
      val am = ctx.getSystemService(Context.ALARM_SERVICE) as? AlarmManager
      am?.cancel(alarmIntent(ctx, null, null))
      val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
      nm?.cancel(WindChangeReceiver.ID_WIND)
    }
  }
}
