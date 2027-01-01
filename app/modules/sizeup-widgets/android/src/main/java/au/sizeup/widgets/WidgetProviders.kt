package au.sizeup.widgets

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.view.View
import android.widget.RemoteViews

/** #1 Quick-launch bar (4x1): Paste job, Find a place, Map; swaps to Resume deployment + Mark here when active. */
class QuickLaunchWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, mgr: AppWidgetManager, ids: IntArray) {
    val snap = WidgetHelper.read(context)
    val day = WidgetHelper.isDay(snap)
    val ql = snap?.optJSONObject("quickLaunch")
    val dep = ql?.optBoolean("deploymentActive", false) == true

    for (id in ids) {
      val views = RemoteViews(context.packageName, R.layout.widget_bar)
      views.setInt(R.id.widget_bar_root, "setBackgroundColor", if (day) WidgetHelper.DAY_BG else WidgetHelper.NIGHT_BG)
      val ink = if (day) WidgetHelper.DAY_INK else WidgetHelper.NIGHT_INK
      val bg = if (day) WidgetHelper.DAY_BG else WidgetHelper.NIGHT_BG

      views.setInt(R.id.btn_primary, "setBackgroundColor", WidgetHelper.AZURE)
      views.setTextColor(R.id.btn_primary, WidgetHelper.WHITE)
      views.setInt(R.id.btn_second, "setBackgroundColor", bg)
      views.setTextColor(R.id.btn_second, ink)
      views.setInt(R.id.btn_third, "setBackgroundColor", bg)
      views.setTextColor(R.id.btn_third, ink)

      if (dep) {
        views.setTextViewText(R.id.btn_primary, "Resume")
        views.setOnClickPendingIntent(R.id.btn_primary, WidgetHelper.actionIntent(context, "deployment", 4201))
        views.setTextViewText(R.id.btn_second, "Mark here")
        views.setOnClickPendingIntent(R.id.btn_second, WidgetHelper.actionIntent(context, "mark", 4202))
        views.setViewVisibility(R.id.btn_third, View.GONE)
      } else {
        views.setTextViewText(R.id.btn_primary, "Paste job")
        views.setOnClickPendingIntent(R.id.btn_primary, WidgetHelper.actionIntent(context, "paste", 4203))
        views.setTextViewText(R.id.btn_second, "Find")
        views.setOnClickPendingIntent(R.id.btn_second, WidgetHelper.actionIntent(context, "find", 4204))
        views.setViewVisibility(R.id.btn_third, View.VISIBLE)
        views.setTextViewText(R.id.btn_third, "Map")
        views.setOnClickPendingIntent(R.id.btn_third, WidgetHelper.actionIntent(context, "map", 4205))
      }
      mgr.updateAppWidget(id, views)
    }
  }
}

/** #6 Active job mini card (4x2): destination, next turn, ETA, nearest hydrant, hazard. */
class ActiveJobWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, mgr: AppWidgetManager, ids: IntArray) {
    val snap = WidgetHelper.read(context)
    val day = WidgetHelper.isDay(snap)
    val job = snap?.optJSONObject("activeJob")
    val now = System.currentTimeMillis()

    for (id in ids) {
      val views = RemoteViews(context.packageName, R.layout.widget_card)
      WidgetHelper.applyTheme(views, day)
      views.setOnClickPendingIntent(R.id.widget_root, WidgetHelper.actionIntent(context, if (job != null) "job" else "paste", 4210))
      WidgetHelper.setLine(views, R.id.widget_label, "Active job")
      if (job != null) {
        WidgetHelper.setLine(views, R.id.widget_title, job.optString("destination"))
        val at = job.optLong("at")
        val body = listOfNotNull(
            job.optString("eta").takeIf { it.isNotBlank() && !WidgetAge.old(at, now, WidgetAge.SHORT) },
            job.optString("nearestHydrant").takeIf { it.isNotBlank() },
        ).joinToString(", ")
        WidgetHelper.setLine(views, R.id.widget_body, body.ifBlank { "Open Sizeup for directions" })
        val hazard = job.optString("hazard").takeIf { it.isNotBlank() }
        WidgetHelper.setLine(views, R.id.widget_band, hazard)
        if (hazard != null) {
          views.setInt(R.id.widget_band, "setBackgroundColor", WidgetHelper.MAGENTA)
          views.setTextColor(R.id.widget_band, WidgetHelper.WHITE)
        }
        WidgetHelper.setLine(views, R.id.widget_footer, "As at ${WidgetAge.at(at, now)}. Tap to open the job")
      } else {
        WidgetHelper.setLine(views, R.id.widget_title, "No active job")
        WidgetHelper.setLine(views, R.id.widget_body, "Tap to paste a job or find a place.")
        WidgetHelper.setLine(views, R.id.widget_band, null)
        WidgetHelper.setLine(views, R.id.widget_footer, "Sizeup")
      }
      mgr.updateAppWidget(id, views)
    }
  }
}

/** #7 Nearby incidents and warnings snapshot (4x2): hides counts past 15 minutes (B42, D126). */
class NearbyWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, mgr: AppWidgetManager, ids: IntArray) {
    val snap = WidgetHelper.read(context)
    val day = WidgetHelper.isDay(snap)
    val near = snap?.optJSONObject("nearby")
    val now = System.currentTimeMillis()

    for (id in ids) {
      val views = RemoteViews(context.packageName, R.layout.widget_card)
      WidgetHelper.applyTheme(views, day)
      views.setOnClickPendingIntent(R.id.widget_root, WidgetHelper.actionIntent(context, "map", 4220))
      WidgetHelper.setLine(views, R.id.widget_label, "Nearby (30 km)")
      WidgetHelper.setLine(views, R.id.widget_band, null)

      val fetchedAt = near?.optLong("fetchedAt", 0L) ?: 0L
      val stale = WidgetAge.old(fetchedAt, now, WidgetAge.SHORT)

      if (near == null) {
        WidgetHelper.setLine(views, R.id.widget_title, "Tap to check")
        WidgetHelper.setLine(views, R.id.widget_body, "Open Sizeup to load nearby incidents and warnings.")
      } else if (stale) {
        WidgetHelper.setLine(views, R.id.widget_title, "Not updated since ${WidgetAge.at(fetchedAt, now)}")
        WidgetHelper.setLine(views, R.id.widget_body, "Tap to check.")
      } else {
        val w = near.optInt("warnings", 0)
        val inc = near.optInt("incidents", 0)
        WidgetHelper.setLine(views, R.id.widget_title, "$w warnings, $inc incidents")
        WidgetHelper.setLine(views, R.id.widget_body, near.optString("topTitle").ifBlank { "None within 30 km." })
      }
      val asAt = if (stale) "" else "As at ${WidgetAge.at(fetchedAt, now)}. "
      WidgetHelper.setLine(views, R.id.widget_footer, "${asAt}For warnings, check VicEmergency.")
      mgr.updateAppWidget(id, views)
    }
  }
}

/** #3 Local conditions and wind change (4x2, B43). */
class ConditionsWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, mgr: AppWidgetManager, ids: IntArray) {
    val snap = WidgetHelper.read(context)
    val day = WidgetHelper.isDay(snap)
    val now = System.currentTimeMillis()
    val cond = snap?.optJSONObject("conditions")?.takeIf { !WidgetAge.old(it.optLong("fetchedAt"), now, WidgetAge.FORECAST_GONE) }

    for (id in ids) {
      val views = RemoteViews(context.packageName, R.layout.widget_card)
      WidgetHelper.applyTheme(views, day)
      views.setOnClickPendingIntent(R.id.widget_root, WidgetHelper.actionIntent(context, "map", 4230))
      val area = cond?.optString("areaName")?.takeIf { it.isNotBlank() } ?: "Local conditions"
      WidgetHelper.setLine(views, R.id.widget_label, area)
      if (cond != null) {
        WidgetHelper.setLine(views, R.id.widget_title, cond.optString("wind"))
        WidgetHelper.setLine(views, R.id.widget_body, cond.optString("air"))
        val change = cond.optString("change").takeIf { it.isNotBlank() && cond.optLong("changeEnds") > now }
        val stale = WidgetAge.old(cond.optLong("fetchedAt"), now, WidgetAge.FORECAST)
        WidgetHelper.setLine(views, R.id.widget_band, change)
        if (change != null) {
          views.setInt(R.id.widget_band, "setBackgroundColor", if (stale) (if (day) WidgetHelper.DAY_BG else WidgetHelper.NIGHT_BG) else WidgetHelper.MAGENTA)
          views.setTextColor(R.id.widget_band, if (stale) WidgetHelper.MAGENTA else WidgetHelper.WHITE)
        }
        val foot = listOfNotNull(
            "Loaded ${WidgetAge.at(cond.optLong("fetchedAt"), now)}",
            if (stale) "Over 3 hours old" else null,
            cond.optString("source").takeIf { it.isNotBlank() },
        ).joinToString(", ")
        WidgetHelper.setLine(views, R.id.widget_footer, foot)
      } else {
        WidgetHelper.setLine(views, R.id.widget_title, "No recent forecast")
        WidgetHelper.setLine(views, R.id.widget_body, "Open Sizeup to load local conditions.")
        WidgetHelper.setLine(views, R.id.widget_band, null)
        WidgetHelper.setLine(views, R.id.widget_footer, "Open-Meteo")
      }
      mgr.updateAppWidget(id, views)
    }
  }
}

/** #5 Active deployment companion (4x2, B44). */
class DeploymentWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, mgr: AppWidgetManager, ids: IntArray) {
    val snap = WidgetHelper.read(context)
    val day = WidgetHelper.isDay(snap)
    val dep = snap?.optJSONObject("deployment")
    val now = System.currentTimeMillis()

    for (id in ids) {
      val views = RemoteViews(context.packageName, R.layout.widget_card)
      WidgetHelper.applyTheme(views, day)
      views.setOnClickPendingIntent(R.id.widget_root, WidgetHelper.actionIntent(context, if (dep != null) "deployment" else "map", 4240))
      WidgetHelper.setLine(views, R.id.widget_label, "Deployment")
      if (dep != null) {
        WidgetHelper.setLine(views, R.id.widget_title, dep.optString("name"))
        val marks = dep.optInt("marks", 0)
        val windAt = dep.optLong("windAt")
        val wind = dep.optString("wind").takeIf { it.isNotBlank() && !WidgetAge.old(windAt, now, WidgetAge.FORECAST) }
        val body = listOfNotNull(
            "Open ${WidgetAge.lasted(now - dep.optLong("startedAt"))}",
            "$marks ${if (marks == 1) "mark" else "marks"}",
            wind,
        ).joinToString(", ")
        WidgetHelper.setLine(views, R.id.widget_body, body)
        val change = dep.optString("change").takeIf { it.isNotBlank() && wind != null && dep.optLong("changeEnds") > now }
        WidgetHelper.setLine(views, R.id.widget_band, change)
        if (change != null) {
          views.setInt(R.id.widget_band, "setBackgroundColor", WidgetHelper.MAGENTA)
          views.setTextColor(R.id.widget_band, WidgetHelper.WHITE)
        }
        WidgetHelper.setLine(views, R.id.widget_footer, if (wind != null) "Wind from Open-Meteo, loaded ${WidgetAge.at(windAt, now)}" else "Tap to open deployment map")
      } else {
        WidgetHelper.setLine(views, R.id.widget_title, "No open deployment")
        WidgetHelper.setLine(views, R.id.widget_body, "Start a deployment from the menu in Sizeup.")
        WidgetHelper.setLine(views, R.id.widget_band, null)
        WidgetHelper.setLine(views, R.id.widget_footer, "Sizeup")
      }
      mgr.updateAppWidget(id, views)
    }
  }
}

/** #9 Nearest water / Quick map (2x2, B44): hydrants in turquoise, Unverified separate; Open map when idle. */
class NearestWaterWidgetProvider : AppWidgetProvider() {
  override fun onUpdate(context: Context, mgr: AppWidgetManager, ids: IntArray) {
    val snap = WidgetHelper.read(context)
    val day = WidgetHelper.isDay(snap)
    val water = snap?.optJSONObject("nearestWater")
    val active = water?.optBoolean("jobActive", false) == true

    for (id in ids) {
      val views = RemoteViews(context.packageName, R.layout.widget_card)
      WidgetHelper.applyTheme(views, day)
      views.setOnClickPendingIntent(R.id.widget_root, WidgetHelper.actionIntent(context, if (active) "job" else "map", 4250))
      WidgetHelper.setLine(views, R.id.widget_label, if (active) "Nearest water to the job" else "Map")
      WidgetHelper.setLine(views, R.id.widget_band, null)
      if (active && water != null) {
        val hydrants = water.optJSONArray("hydrants")
        val hLines = mutableListOf<String>()
        if (hydrants != null) {
          for (i in 0 until hydrants.length()) {
            val o = hydrants.optJSONObject(i) ?: continue
            hLines.add("${o.optString("label")}: ${o.optString("dist")}")
          }
        }
        WidgetHelper.setLine(views, R.id.widget_title, hLines.firstOrNull() ?: "No hydrants nearby")
        views.setTextColor(R.id.widget_title, WidgetHelper.TURQUOISE)
        val extra = mutableListOf<String>()
        if (hLines.size > 1) extra.add(hLines[1])
        val unv = water.optJSONArray("unverified")
        if (unv != null && unv.length() > 0) {
          val u = unv.optJSONObject(0)
          if (u != null) extra.add("${u.optString("label")}: ${u.optString("dist")}")
        }
        WidgetHelper.setLine(views, R.id.widget_body, extra.joinToString("\n").ifBlank { null })
        WidgetHelper.setLine(views, R.id.widget_footer, "Tap for water list")
      } else {
        WidgetHelper.setLine(views, R.id.widget_title, "Open map")
        WidgetHelper.setLine(views, R.id.widget_body, "Hydrants show here during a job.")
        WidgetHelper.setLine(views, R.id.widget_footer, "Sizeup")
      }
      mgr.updateAppWidget(id, views)
    }
  }
}
