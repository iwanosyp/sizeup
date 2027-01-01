package au.sizeup.widgets

import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

/** How old is too old, and the words for it. Worked out each time a widget is drawn, as Sizeup is closed for most of them. */
object WidgetAge {
  const val MIN = 60_000L
  /** Nearby counts, and a job's arrival time. */
  const val SHORT = 15 * MIN
  /** A forecast is marked old. */
  const val FORECAST = 180 * MIN
  /** A forecast is taken off. */
  const val FORECAST_GONE = 720 * MIN

  /** A time in the future (the phone's clock was changed) or none counts as too old. */
  fun old(at: Long, now: Long, limit: Long): Boolean = at <= 0L || at > now + MIN || now - at > limit

  /** "14:02", "yesterday, 14:02" or "24 Nov, 14:02", as in app/src/time.ts. */
  fun at(t: Long, now: Long): String {
    val clock = SimpleDateFormat("HH:mm", Locale.ENGLISH).format(Date(t))
    val day = Calendar.getInstance().apply { timeInMillis = now }
    if (sameDay(t, day)) return clock
    day.add(Calendar.DAY_OF_YEAR, -1)
    if (sameDay(t, day)) return "yesterday, $clock"
    return SimpleDateFormat("d MMM", Locale.ENGLISH).format(Date(t)) + ", $clock"
  }

  private fun sameDay(t: Long, day: Calendar): Boolean {
    val c = Calendar.getInstance().apply { timeInMillis = t }
    return c.get(Calendar.YEAR) == day.get(Calendar.YEAR) && c.get(Calendar.DAY_OF_YEAR) == day.get(Calendar.DAY_OF_YEAR)
  }

  fun lasted(ms: Long): String {
    val m = (ms / MIN).coerceAtLeast(0L)
    return if (m >= 60) "${m / 60} h ${m % 60} min" else "$m min"
  }

  /** The soonest time a widget has to be drawn again, or null. Each time is when something goes out of date. */
  fun next(now: Long, times: List<Long>): Long? = times.filter { it > now }.minOrNull()
}
