package io.github.iwanosyp.sizeup.s19;

import android.content.Context;
import android.content.SharedPreferences;

import java.io.File;
import java.io.FileWriter;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/**
 * The test app's log, in this app's own storage on the phone. It holds times, lengths and
 * yes-or-no checks only, never notification text. Nothing is sent anywhere.
 */
final class EntryLog {
    private static final String FILE = "log.txt";
    private static final SimpleDateFormat WHEN = new SimpleDateFormat("EEE d MMM HH:mm:ss", Locale.ENGLISH);

    static synchronized void add(Context c, String line) {
        try (FileWriter w = new FileWriter(new File(c.getFilesDir(), FILE), StandardCharsets.UTF_8, true)) {
            w.write(WHEN.format(new Date()) + " · " + line + "\n");
        } catch (IOException ignored) {
            // A lost line shows as a gap in the counts; there is nothing else to do with it.
        }
    }

    /** The newest lines first. */
    static synchronized List<String> lines(Context c, int most) {
        File f = new File(c.getFilesDir(), FILE);
        if (!f.exists()) return Collections.emptyList();
        try {
            List<String> all = new ArrayList<>(Files.readAllLines(f.toPath(), StandardCharsets.UTF_8));
            Collections.reverse(all);
            return all.subList(0, Math.min(most, all.size()));
        } catch (IOException e) {
            return Collections.singletonList("Couldn't read the log: " + e.getMessage());
        }
    }

    static synchronized void clear(Context c) {
        new File(c.getFilesDir(), FILE).delete();
        counts(c).edit().clear().putLong("since", System.currentTimeMillis()).apply();
    }

    static SharedPreferences counts(Context c) {
        return c.getSharedPreferences("counts", Context.MODE_PRIVATE);
    }

    static synchronized void count(Context c, String name) {
        SharedPreferences p = counts(c);
        SharedPreferences.Editor e = p.edit().putInt(name, p.getInt(name, 0) + 1);
        if (!p.contains("since")) e.putLong("since", System.currentTimeMillis());
        e.apply();
    }

    static String since(Context c) {
        long t = counts(c).getLong("since", 0);
        return t == 0 ? "nothing yet" : WHEN.format(new Date(t));
    }
}
