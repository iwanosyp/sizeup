package io.github.iwanosyp.sizeup.s19;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * What the test app notes about one notification's text: yes or no for each part of a
 * page, the event code's letters and the category word. Never the text itself, and
 * nothing that names a place, a person or a job. Pure Java, so it can be tried off the phone.
 */
final class Check {
    boolean hidden, alert, road, corner, mapPage, gridRef, eventNoAtEnd, cancel, strikeTeam, cutMark;
    /** EMERGENCY, NON-EMERGENCY, ADMIN, or "-". A fixed word, not page text. */
    String category = "-";
    /** The event code's letters and level, such as STRU C1, or "-". A type, not page text. */
    String type = "-";
    /** In memory only, never written down: the event number, to spot the same job twice. */
    String key;

    private static final Pattern HIDDEN = Pattern.compile("(?i)sensitive notification content hidden|content hidden");
    private static final Pattern CATEGORY = Pattern.compile("\\b(NON-EMERGENCY|EMERGENCY|ADMIN)\\b");
    private static final Pattern ALERT = Pattern.compile("\\bALERT\\b");
    private static final Pattern TYPE = Pattern.compile("\\bALERT\\s+\\S+\\s+([A-Z&]{2,5}?)C(\\d)\\b");
    private static final Pattern ROAD = Pattern.compile(
        "\\b[A-Z]{2,}\\s(?:RD|ST|AV|AVE|CCT|CT|DR|HWY|LANE|LN|PDE|CRES|CR|PL|TCE|WAY|GR|GV|BVD|BLVD|CL|ESP|TRK|TK|SQ|FWY|STRP)\\b");
    private static final Pattern CORNER = Pattern.compile("\\bCNR\\s");
    private static final Pattern MAP_PAGE = Pattern.compile("\\b(?:M|SVC)\\s\\d{1,4}\\s[A-Z]\\d{1,2}\\b");
    private static final Pattern GRID = Pattern.compile("\\(\\d{6}\\)");
    private static final Pattern EVENT_END = Pattern.compile("\\b([A-Z]\\d{9})\\s*$");
    private static final Pattern EVENT_ANY = Pattern.compile("\\b([A-Z]\\d{9})\\b");
    private static final Pattern CANCEL = Pattern.compile("\\bCANCEL\\b");
    private static final Pattern STRIKE = Pattern.compile("\\bSTRIKE TEAM\\b");

    static Check of(String text) {
        Check c = new Check();
        String t = text == null ? "" : text.trim();
        c.hidden = HIDDEN.matcher(t).find();
        Matcher m = CATEGORY.matcher(t);
        if (m.find()) c.category = m.group(1);
        c.alert = ALERT.matcher(t).find();
        m = TYPE.matcher(t);
        if (m.find()) c.type = m.group(1) + " C" + m.group(2);
        c.road = ROAD.matcher(t).find();
        c.corner = CORNER.matcher(t).find();
        c.mapPage = MAP_PAGE.matcher(t).find();
        c.gridRef = GRID.matcher(t).find();
        m = EVENT_END.matcher(t);
        c.eventNoAtEnd = m.find();
        m = EVENT_ANY.matcher(t);
        if (m.find()) c.key = m.group(1);
        c.cancel = CANCEL.matcher(t).find();
        c.strikeTeam = STRIKE.matcher(t).find();
        c.cutMark = t.endsWith("…") || t.endsWith("...");
        return c;
    }

    /** A job, as far as the test app can tell: ALERT and a road or a corner. */
    boolean job() { return alert && (road || corner) && !cancel; }

    /** One line for the log, from the yes-or-no parts only. */
    String summary() {
        List<String> on = new ArrayList<>();
        if (hidden) on.add("TEXT HIDDEN");
        if (alert) on.add("alert");
        if (road) on.add("road");
        if (corner) on.add("corner");
        if (mapPage) on.add("map page");
        if (gridRef) on.add("grid ref");
        if (eventNoAtEnd) on.add("event no. at end");
        else if (key != null) on.add("event no. not at end");
        if (cancel) on.add("cancel");
        if (strikeTeam) on.add("strike team");
        if (cutMark) on.add("ends in ...");
        return category + " " + type + " · " + (on.isEmpty() ? "nothing found" : String.join(", ", on));
    }
}
