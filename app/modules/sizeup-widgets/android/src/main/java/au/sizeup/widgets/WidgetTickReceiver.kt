package au.sizeup.widgets

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Draws the widgets again when something on them goes out of date, with Sizeup closed or not. */
class WidgetTickReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) = WidgetHelper.refreshAll(context)
}
