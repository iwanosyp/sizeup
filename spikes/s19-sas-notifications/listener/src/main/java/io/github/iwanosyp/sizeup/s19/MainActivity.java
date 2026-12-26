package io.github.iwanosyp.sizeup.s19;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

/** The test app's one screen: is it listening, the counts, and the log. */
public class MainActivity extends Activity {
    private TextView status, log;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        int pad = (int) (16 * getResources().getDisplayMetrics().density);
        col.setPadding(pad, pad * 2, pad, pad * 2);

        TextView head = new TextView(this);
        head.setTextSize(20);
        head.setText("S19 test: SAS notifications\nThrowaway, for Alex's testing. Not Sizeup. It keeps times, lengths and yes-or-no checks, never the text, and sends nothing.");
        col.addView(head);

        status = new TextView(this);
        status.setTextSize(17);
        status.setPadding(0, pad, 0, pad);
        col.addView(status);

        col.addView(button("Notification access settings", v -> startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))));
        col.addView(button("Battery settings for apps", v -> startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))));
        col.addView(button("Refresh", v -> refresh()));
        col.addView(button("Clear the log", v -> new AlertDialog.Builder(this)
            .setMessage("Clear the log and the counts?")
            .setNegativeButton("Keep", null)
            .setPositiveButton("Clear", (d, w) -> { EntryLog.clear(this); refresh(); })
            .show()));

        log = new TextView(this);
        log.setTextSize(14);
        log.setTextIsSelectable(true);
        log.setPadding(0, pad, 0, 0);
        col.addView(log);

        ScrollView s = new ScrollView(this);
        s.addView(col);
        setContentView(s);
    }

    @Override
    protected void onResume() {
        super.onResume();
        refresh();
    }

    private Button button(String label, View.OnClickListener on) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setOnClickListener(on);
        return b;
    }

    private boolean listening() {
        String on = Settings.Secure.getString(getContentResolver(), "enabled_notification_listeners");
        return on != null && on.contains(new ComponentName(this, Listener.class).flattenToString());
    }

    private void refresh() {
        PowerManager pm = getSystemService(PowerManager.class);
        boolean free = pm != null && pm.isIgnoringBatteryOptimizations(getPackageName());
        SharedPreferences c = EntryLog.counts(this);
        status.setText(
            "Notification access: " + (listening() ? "ON" : "OFF, turn it on below") + "\n"
            + "Battery: " + (free ? "not optimised" : "optimised (Android may stop it)") + "\n"
            + "Phone: " + Build.MANUFACTURER + " " + Build.MODEL + ", Android " + Build.VERSION.RELEASE + "\n\n"
            + "Since " + EntryLog.since(this) + ", from SAS:\n"
            + "  notifications " + c.getInt("sas", 0) + "\n"
            + "  jobs " + c.getInt("jobs", 0) + " (compare with SAS's own event list)\n"
            + "  text hidden by Android " + c.getInt("hidden", 0) + "\n"
            + "  jobs cut short (no event no. at the end) " + c.getInt("cut", 0) + "\n"
            + "  same job again " + c.getInt("repeats", 0) + "\n"
            + "Listener started " + c.getInt("connected", 0) + " times, stopped by Android " + c.getInt("disconnected", 0) + " times");
        StringBuilder sb = new StringBuilder("Log, newest first:\n\n");
        for (String l : EntryLog.lines(this, 200)) sb.append(l).append("\n\n");
        log.setText(sb);
    }
}
