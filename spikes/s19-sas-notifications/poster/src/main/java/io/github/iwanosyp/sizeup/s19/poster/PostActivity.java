package io.github.iwanosyp.sizeup.s19.poster;

import android.Manifest;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

/**
 * Posts notifications shaped like SAS pages, so the S19 test app can be tried with no real
 * job. Every detail is made up: the layouts are the ones in app/test/page.test.ts.
 */
public class PostActivity extends Activity {
    private static final String CHANNEL = "pages";
    private static final String END = " M 123 F10 (123456) F CAAAA CBBBB P01B P02 F260100001";

    /** Title, then text. */
    private static final String[][] PAGES = {
        { "EMERGENCY", "<EXAMPLE GROUP>\nALERT 01234 STRUC1 FIRE ALARM OPERATING 12 WATTLE RD PELICAN GROVE /HERON ST //TERN CCT" + END },
        { "EMERGENCY", "<EXAMPLE GROUP>\nALERT 01234 STRUC1 FIRE ALARM OPERATING 12 WATTLE RD PELICAN GROVE" + END },
        { "EMERGENCY", "<EXAMPLE GROUP>\nALERT GULL1 NOSTC1 BOAT FIRE GULL HEADS RD GULL HEADS" + END },
        { "EMERGENCY", "<EXAMPLE GROUP>\nALERT BANK7 G&SC1 GRASS AND SCRUB FIRE - SPREADING CNR CURLEW BRIDGE RD/STILTS RD BANKSIA" + END },
        { "EMERGENCY", "<EXAMPLE GROUP>\nALERT 01234 RESCC1 * VEHICLE ACCIDENT - POSS PERSON TRAPPED GULL HEADS-PELICAN GROVE RD PELICAN GROVE" + END },
        { "EMERGENCY", "<EXAMPLE GROUP>\nALERT STRIKE TEAM 0101 CODE 1 AAAAT1 BBBBFC ST0101 ASSEMBLE AT EASTCLIFF CFA STATION 56 IBIS ST EASTCLIFF /EGRET ST" + END },
        { "NON-EMERGENCY", "<EXAMPLE GROUP>\nRE: EVENT F260100001 - CANCEL RESPONSE NOT REQUIRED" },
        { "ADMIN", "<EXAMPLE GROUP>\nDuty tankers for the week from midnight Sunday are Gull Heads, Eastcliff and Banksia." },
        // Mostly numbers, to see whether Android 15 or later takes it for a login code and hides it.
        { "EMERGENCY", "<EXAMPLE GROUP>\nALERT 01234 ALARC1 123456 12 WATTLE RD PELICAN GROVE M 123 F10 (123456) 654321 F260100001" },
    };
    private static final String[] NAMES = {
        "Structure, two cross streets", "Structure, no cross streets", "No number", "Corner",
        "Road named after two suburbs", "Strike team", "Cancellation", "Admin message", "Mostly numbers",
    };

    private int next = 1;
    private CheckBox later;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        NotificationManager nm = getSystemService(NotificationManager.class);
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Made-up pages", NotificationManager.IMPORTANCE_HIGH);
        nm.createNotificationChannel(ch);
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, 1);
        }

        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        int pad = (int) (16 * getResources().getDisplayMetrics().density);
        col.setPadding(pad, pad * 2, pad, pad * 2);
        TextView head = new TextView(this);
        head.setTextSize(20);
        head.setText("S19 made-up pages\nEach button posts a notification shaped like a SAS page, with every detail made up. Throwaway, for testing the S19 test app. Not Sizeup.");
        col.addView(head);

        later = new CheckBox(this);
        later.setText("Post 30 seconds after the tap (time to lock the phone)");
        col.addView(later);

        for (int i = 0; i < PAGES.length; i++) {
            final int at = i;
            Button btn = new Button(this);
            btn.setAllCaps(false);
            btn.setText(NAMES[i]);
            btn.setOnClickListener(v -> post(at));
            col.addView(btn);
        }
        ScrollView s = new ScrollView(this);
        s.addView(col);
        setContentView(s);
    }

    private void post(int i) {
        String title = PAGES[i][0], text = PAGES[i][1];
        int id = next++;
        Notification n = new Notification.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(new Notification.BigTextStyle().bigText(text))
            .setAutoCancel(true)
            .build();
        Runnable go = () -> getSystemService(NotificationManager.class).notify(id, n);
        if (later.isChecked()) new Handler(Looper.getMainLooper()).postDelayed(go, 30_000);
        else go.run();
    }
}
