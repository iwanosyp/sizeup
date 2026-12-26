package io.github.iwanosyp.sizeup.s19;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import java.util.HashMap;
import java.util.Map;

/**
 * Spike S19 (`docs/spikes/s19-sas-notifications.md` (not in the public copy)). Android hands this service every
 * notification once notification access is on. It looks at SAS's and the made-up page
 * app's only, and drops every other one before reading anything from it.
 *
 * For each one it keeps: when, field lengths, and the yes-or-no checks in Check. The text
 * is read in memory and dropped when this method returns. It is never written, logged or sent.
 */
public class Listener extends NotificationListenerService {
    static final String SAS = "au.gov.vic.emv.sas";
    static final String POSTER = "io.github.iwanosyp.sizeup.s19.poster";

    /** In memory only: when each notification showed, to time how long it stayed up. */
    private final Map<String, Long> shown = new HashMap<>();
    /** In memory only: the last event numbers seen, to spot the same job sent twice. */
    private final Map<String, Long> recent = new HashMap<>();

    @Override
    public void onListenerConnected() {
        int showing = 0;
        try {
            StatusBarNotification[] all = getActiveNotifications();
            if (all != null) for (StatusBarNotification n : all) if (watched(n)) showing++;
        } catch (RuntimeException ignored) {
            // Some phones refuse this straight after connecting; the count is only a guide.
        }
        EntryLog.count(this, "connected");
        EntryLog.add(this, "listening (" + showing + " from SAS or test showing)");
    }

    @Override
    public void onListenerDisconnected() {
        EntryLog.count(this, "disconnected");
        EntryLog.add(this, "STOPPED LISTENING: Android disconnected the listener");
    }

    private static boolean watched(StatusBarNotification n) {
        String p = n.getPackageName();
        return SAS.equals(p) || POSTER.equals(p);
    }

    @Override
    public void onNotificationPosted(StatusBarNotification n) {
        if (!watched(n)) return; // every other app's notification is dropped unread
        boolean test = POSTER.equals(n.getPackageName());
        Notification no = n.getNotification();
        Bundle x = no.extras;

        CharSequence title = x.getCharSequence(Notification.EXTRA_TITLE);
        CharSequence text = x.getCharSequence(Notification.EXTRA_TEXT);
        CharSequence big = x.getCharSequence(Notification.EXTRA_BIG_TEXT);
        CharSequence sub = x.getCharSequence(Notification.EXTRA_SUB_TEXT);
        CharSequence[] lines = x.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);

        StringBuilder all = new StringBuilder();
        for (CharSequence s : new CharSequence[] { title, big != null ? big : text, sub }) {
            if (s != null) all.append(s).append(' ');
        }
        if (lines != null) for (CharSequence s : lines) all.append(s).append(' ');
        Check c = Check.of(all.toString());

        long now = System.currentTimeMillis();
        boolean repeat = false;
        if (c.key != null) {
            Long seen = recent.get(c.key);
            repeat = seen != null && now - seen < 10 * 60_000;
            recent.put(c.key, now);
        }
        recent.values().removeIf(t -> now - t > 60 * 60_000);
        shown.put(n.getKey(), now);

        String src = test ? "test" : "SAS";
        if (!test) {
            EntryLog.count(this, "sas");
            if (c.job()) EntryLog.count(this, "jobs");
            if (c.hidden) EntryLog.count(this, "hidden");
            if (c.job() && !c.eventNoAtEnd) EntryLog.count(this, "cut");
            if (repeat) EntryLog.count(this, "repeats");
        }
        EntryLog.add(this, src + (n.isOngoing() ? " (ongoing)" : "") + (repeat ? " SAME JOB AGAIN" : "")
            + " · " + c.summary()
            + " · lengths title " + len(title) + ", text " + len(text) + ", big text " + len(big)
            + ", sub " + len(sub) + ", lines " + (lines == null ? 0 : lines.length)
            + " · posted " + Math.max(0, now - n.getPostTime()) / 100 / 10.0 + " s before"
            + " · channel " + (no.getChannelId() == null ? "-" : no.getChannelId().length() + " chars"));
    }

    @Override
    public void onNotificationRemoved(StatusBarNotification n, RankingMap r, int reason) {
        if (!watched(n)) return;
        Long at = shown.remove(n.getKey());
        String how;
        switch (reason) {
            case REASON_CLICK: how = "tapped"; break;
            case REASON_CANCEL: how = "swiped away"; break;
            case REASON_CANCEL_ALL: how = "cleared with the rest"; break;
            case REASON_APP_CANCEL: how = "taken down by the app"; break;
            case REASON_TIMEOUT: how = "timed out"; break;
            default: how = "removed (reason " + reason + ")";
        }
        EntryLog.add(this, (POSTER.equals(n.getPackageName()) ? "test" : "SAS") + " " + how
            + (at == null ? " (shown before the listener started)" : " after " + (System.currentTimeMillis() - at) / 1000 + " s"));
    }

    private static int len(CharSequence s) { return s == null ? 0 : s.length(); }
}
