package au.sizeup.widgets

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject

/** Shared snapshot reader, Night/Day colours (docs/style-guide.html), and deep-link builder for Sizeup widgets. */
object WidgetHelper {
  private const val PREFS = "sizeup-widgets"
  private const val KEY = "snapshot"

  val AZURE = Color.parseColor("#3454D1")
  val TURQUOISE = Color.parseColor("#34D1BF")
  val MAGENTA = Color.parseColor("#D1345B")
  val WHITE = Color.parseColor("#FFFFFF")
  val NIGHT_BG = Color.parseColor("#070707")
  val NIGHT_INK = Color.parseColor("#EFEFEF")
  val NIGHT_QUIET = Color.parseColor("#B4B4B4")
  val DAY_BG = Color.parseColor("#EFEFEF")
  val DAY_INK = Color.parseColor("#070707")
  val DAY_QUIET = Color.parseColor("#4A4A4A")

  fun save(context: Context, json: String?) {
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    if (json == null) prefs.edit().remove(KEY).apply()
    else prefs.edit().putString(KEY, json).apply()
    refreshAll(context)
  }

  fun read(context: Context): JSONObject? {
    val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null) ?: return null
    return try { JSONObject(raw) } catch (_: Exception) { null }
  }

  fun isDay(snap: JSONObject?): Boolean = snap?.optString("look") == "day"

  fun actionIntent(context: Context, action: String, reqCode: Int): PendingIntent {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse("sizeup://widget/$action")).apply {
      setPackage(context.packageName)
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    }
    return PendingIntent.getActivity(
        context,
        reqCode,
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  fun applyTheme(views: RemoteViews, day: Boolean) {
    views.setInt(R.id.widget_root, "setBackgroundColor", if (day) DAY_BG else NIGHT_BG)
    views.setTextColor(R.id.widget_label, if (day) DAY_QUIET else NIGHT_QUIET)
    views.setTextColor(R.id.widget_title, if (day) DAY_INK else NIGHT_INK)
    views.setTextColor(R.id.widget_body, if (day) DAY_INK else NIGHT_INK)
    views.setTextColor(R.id.widget_footer, if (day) DAY_QUIET else NIGHT_QUIET)
  }

  fun setLine(views: RemoteViews, id: Int, text: String?) {
    if (text.isNullOrBlank()) {
      views.setViewVisibility(id, View.GONE)
    } else {
      views.setViewVisibility(id, View.VISIBLE)
      views.setTextViewText(id, text)
    }
  }

  fun refreshAll(context: Context) {
    val mgr = AppWidgetManager.getInstance(context)
    val providers = listOf(
        QuickLaunchWidgetProvider::class.java,
        ActiveJobWidgetProvider::class.java,
        NearbyWidgetProvider::class.java,
        ConditionsWidgetProvider::class.java,
        DeploymentWidgetProvider::class.java,
        NearestWaterWidgetProvider::class.java,
    )
    for (cls in providers) {
      val ids = mgr.getAppWidgetIds(ComponentName(context, cls))
      if (ids.isEmpty()) continue
      val intent = Intent(context, cls).apply {
        action = AppWidgetManager.ACTION_APPWIDGET_UPDATE
        putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
      }
      context.sendBroadcast(intent)
    }
  }
}
