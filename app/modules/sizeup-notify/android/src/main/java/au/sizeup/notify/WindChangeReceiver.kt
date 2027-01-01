package au.sizeup.notify

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build

/** Posts a scheduled deployment wind-change notification when Sizeup is in the background (B39). */
class WindChangeReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val title = intent.getStringExtra(EXTRA_TITLE) ?: return
    val body = intent.getStringExtra(EXTRA_BODY) ?: return
    postWindChange(context, title, body)
  }

  companion object {
    const val CHANNEL_DIRECTIONS = "sizeup_directions"
    const val CHANNEL_WIND = "sizeup_wind"
    const val ID_DIRECTIONS = 3801
    const val ID_WIND = 3901
    const val ALARM_REQ = 3902
    const val EXTRA_TITLE = "title"
    const val EXTRA_BODY = "body"

    fun canPost(context: Context): Boolean {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        if (context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
          return false
        }
      }
      val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return false
      return nm.areNotificationsEnabled()
    }

    fun launchPendingIntent(context: Context, requestCode: Int): PendingIntent? {
      val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
      launch.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
      return PendingIntent.getActivity(
          context,
          requestCode,
          launch,
          PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
    }

    fun ensureChannel(nm: NotificationManager, id: String, name: String, importance: Int) {
      if (nm.getNotificationChannel(id) != null) return
      nm.createNotificationChannel(NotificationChannel(id, name, importance))
    }

    fun postWindChange(context: Context, title: String, body: String) {
      if (!canPost(context)) return
      val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
      ensureChannel(nm, CHANNEL_WIND, "Wind change", NotificationManager.IMPORTANCE_DEFAULT)
      val builder = Notification.Builder(context, CHANNEL_WIND)
          .setSmallIcon(context.applicationInfo.icon)
          .setContentTitle(title)
          .setContentText(body)
          .setStyle(Notification.BigTextStyle().bigText(body))
          .setAutoCancel(true)
          .setOnlyAlertOnce(true)
      launchPendingIntent(context, ID_WIND)?.let { builder.setContentIntent(it) }
      nm.notify(ID_WIND, builder.build())
    }
  }
}
