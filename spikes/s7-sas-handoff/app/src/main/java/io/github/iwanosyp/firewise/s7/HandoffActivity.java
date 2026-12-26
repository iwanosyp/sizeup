package io.github.iwanosyp.firewise.s7;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Bundle;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.text.SimpleDateFormat;
import java.util.Arrays;
import java.util.Date;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * S7 SAS handoff test. Records every detail of the intent that opened it,
 * keeps a log on the phone, and can forward the location to Google Maps or Waze.
 * Nothing leaves the phone unless the user taps Share or Copy.
 */
public class HandoffActivity extends Activity {

    private static final String LOG_FILE = "handoffs.log";
    private static final Pattern LAT_LON =
            Pattern.compile("(-?\\d{1,3}\\.\\d+)\\s*,\\s*(-?\\d{1,3}\\.\\d+)");

    private TextView latestView;
    private TextView historyView;
    private String latestText = "";
    private String latLon; // "lat,lon" if one was found

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        buildUi();
        handle(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handle(intent);
    }

    private void handle(Intent intent) {
        boolean launcher = Intent.ACTION_MAIN.equals(intent.getAction());
        if (launcher) {
            latestText = "Opened from the launcher. No handoff to record.\n"
                    + "Tap navigate in SAS to test.";
            latLon = null;
        } else {
            latestText = describe(intent);
            latLon = findLatLon(intent);
            appendLog(latestText);
        }
        latestView.setText(latestText);
        historyView.setText(readLog());
    }

    /** Everything we can learn about the intent, as plain text. */
    private String describe(Intent intent) {
        StringBuilder sb = new StringBuilder();
        String now = new SimpleDateFormat("yyyy-MM-dd HH:mm:ss Z", Locale.ROOT).format(new Date());
        sb.append("time: ").append(now).append('\n');
        sb.append("action: ").append(intent.getAction()).append('\n');
        sb.append("data: ").append(intent.getDataString()).append('\n');
        Uri data = intent.getData();
        if (data != null) {
            sb.append("  scheme: ").append(data.getScheme()).append('\n');
            sb.append("  host: ").append(data.getHost()).append('\n');
            sb.append("  path: ").append(data.getPath()).append('\n');
            sb.append("  query: ").append(data.getQuery()).append('\n');
            if (data.isHierarchical()) {
                for (String name : data.getQueryParameterNames()) {
                    sb.append("    ").append(name).append(" = ")
                            .append(data.getQueryParameter(name)).append('\n');
                }
            } else {
                sb.append("  scheme-specific: ").append(data.getSchemeSpecificPart()).append('\n');
            }
        }
        sb.append("type: ").append(intent.getType()).append('\n');
        Set<String> categories = intent.getCategories();
        sb.append("categories: ").append(categories == null ? "none" : categories).append('\n');
        sb.append("flags: 0x").append(Integer.toHexString(intent.getFlags())).append('\n');
        sb.append("package: ").append(intent.getPackage()).append('\n');
        sb.append("component: ").append(intent.getComponent()).append('\n');
        Uri referrer = getReferrer();
        sb.append("referrer: ").append(referrer == null ? "unknown" : referrer).append('\n');
        sb.append("calling package: ").append(getCallingPackage()).append('\n');

        Bundle extras = intent.getExtras();
        if (extras == null || extras.isEmpty()) {
            sb.append("extras: none\n");
        } else {
            sb.append("extras:\n");
            for (String key : extras.keySet()) {
                Object value = extras.get(key);
                sb.append("  ").append(key).append(" (")
                        .append(value == null ? "null" : value.getClass().getSimpleName())
                        .append(") = ").append(valueToString(value)).append('\n');
            }
        }
        return sb.toString();
    }

    private static String valueToString(Object value) {
        if (value == null) return "null";
        if (value instanceof Object[]) return Arrays.toString((Object[]) value);
        if (value instanceof int[]) return Arrays.toString((int[]) value);
        if (value instanceof long[]) return Arrays.toString((long[]) value);
        if (value instanceof double[]) return Arrays.toString((double[]) value);
        if (value instanceof float[]) return Arrays.toString((float[]) value);
        return String.valueOf(value);
    }

    /** First "lat,lon" pair found in the link or shared text, if any. */
    private static String findLatLon(Intent intent) {
        String haystack = String.valueOf(intent.getDataString());
        CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        if (text != null) haystack += " " + text;
        Matcher m = LAT_LON.matcher(Uri.decode(haystack));
        // Skip geo:0,0 (means "use the query instead").
        while (m.find()) {
            double lat = Double.parseDouble(m.group(1));
            double lon = Double.parseDouble(m.group(2));
            if (lat != 0 || lon != 0) return m.group(1) + "," + m.group(2);
        }
        return null;
    }

    /** The q= value of a link; works for opaque links like geo:0,0?q=... too. */
    private static String queryOf(Uri data) {
        Matcher m = Pattern.compile("[?&]q=([^&]*)").matcher(data.toString());
        return m.find() ? Uri.decode(m.group(1)) : data.toString();
    }

    private void forwardTo(String target) {
        Intent original = getIntent();
        Uri uri;
        if (latLon != null) {
            uri = "waze".equals(target)
                    ? Uri.parse("https://waze.com/ul?ll=" + latLon + "&navigate=yes")
                    : Uri.parse("google.navigation:q=" + latLon);
        } else {
            String q = original.getData() != null ? queryOf(original.getData())
                    : String.valueOf(original.getCharSequenceExtra(Intent.EXTRA_TEXT));
            uri = "waze".equals(target)
                    ? Uri.parse("https://waze.com/ul?q=" + Uri.encode(q) + "&navigate=yes")
                    : Uri.parse("google.navigation:q=" + Uri.encode(q));
        }
        Intent nav = new Intent(Intent.ACTION_VIEW, uri);
        nav.setPackage("waze".equals(target) ? "com.waze" : "com.google.android.apps.maps");
        try {
            startActivity(nav);
        } catch (Exception e) {
            Toast.makeText(this, "Could not open " + target + ": " + e.getMessage(),
                    Toast.LENGTH_LONG).show();
        }
    }

    // ---- log on the phone ----

    private void appendLog(String entry) {
        File f = new File(getFilesDir(), LOG_FILE);
        try (FileOutputStream out = new FileOutputStream(f, true)) {
            out.write((entry + "----\n").getBytes(StandardCharsets.UTF_8));
        } catch (IOException e) {
            Toast.makeText(this, "Log write failed: " + e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    private String readLog() {
        File f = new File(getFilesDir(), LOG_FILE);
        if (!f.exists()) return "(empty)";
        try {
            return new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8);
        } catch (IOException e) {
            return "(could not read log: " + e.getMessage() + ")";
        }
    }

    private void clearLog() {
        new File(getFilesDir(), LOG_FILE).delete();
        historyView.setText("(empty)");
    }

    // ---- UI, built in code to keep the spike tiny ----

    private void buildUi() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        int pad = (int) (16 * getResources().getDisplayMetrics().density);
        root.setPadding(pad, pad, pad, pad);

        root.addView(heading("Latest handoff"));
        latestView = mono();
        root.addView(latestView);

        LinearLayout row1 = row();
        row1.addView(button("Google Maps", v -> forwardTo("google")));
        row1.addView(button("Waze", v -> forwardTo("waze")));
        root.addView(row1);

        LinearLayout row2 = row();
        row2.addView(button("Copy", v -> copy(latestText)));
        row2.addView(button("Share log", v -> share(readLog())));
        row2.addView(button("Clear log", v -> clearLog()));
        root.addView(row2);

        root.addView(heading("All handoffs on this phone"));
        historyView = mono();
        root.addView(historyView);

        ScrollView scroll = new ScrollView(this);
        scroll.addView(root);
        setContentView(scroll);
    }

    private TextView heading(String text) {
        TextView t = new TextView(this);
        t.setText(text);
        t.setTextSize(20);
        t.setTypeface(Typeface.DEFAULT_BOLD);
        t.setPadding(0, 24, 0, 8);
        return t;
    }

    private TextView mono() {
        TextView t = new TextView(this);
        t.setTypeface(Typeface.MONOSPACE);
        t.setTextSize(13);
        t.setTextIsSelectable(true);
        return t;
    }

    private LinearLayout row() {
        LinearLayout r = new LinearLayout(this);
        r.setOrientation(LinearLayout.HORIZONTAL);
        return r;
    }

    private Button button(String label, android.view.View.OnClickListener onClick) {
        Button b = new Button(this);
        b.setText(label);
        b.setOnClickListener(onClick);
        b.setLayoutParams(new LinearLayout.LayoutParams(0,
                ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        return b;
    }

    private void copy(String text) {
        ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
        cm.setPrimaryClip(ClipData.newPlainText("S7 handoff", text));
        Toast.makeText(this, "Copied", Toast.LENGTH_SHORT).show();
    }

    private void share(String text) {
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType("text/plain");
        send.putExtra(Intent.EXTRA_TEXT, text);
        startActivity(Intent.createChooser(send, "Share S7 log"));
    }
}
