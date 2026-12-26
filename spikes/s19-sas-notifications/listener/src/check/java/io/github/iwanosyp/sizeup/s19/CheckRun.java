package io.github.iwanosyp.sizeup.s19;

/**
 * Tries Check on made-up pages, off the phone (README, Check the checker). The pages are the
 * made-up layouts in app/test/page.test.ts: no real page text goes here.
 */
public final class CheckRun {
    private static int failed = 0;

    private static void expect(String name, String text, boolean job, String type, boolean eventEnd) {
        Check c = Check.of(text);
        boolean ok = c.job() == job && c.type.equals(type) && c.eventNoAtEnd == eventEnd;
        if (!ok) failed++;
        System.out.println((ok ? "pass  " : "FAIL  ") + name + "  ->  job " + c.job() + ", " + c.summary());
    }

    public static void main(String[] args) {
        String end = " M 123 F10 (123456) F CAAAA CBBBB P01B P02 F260100001";
        expect("cross streets", "EMERGENCY ALERT 01234 ALARC1 ASE - INSIDE FIP FRONT ENTRY EXAMPLE RETIRE VILL 12 WATTLE RD PELICAN GROVE /HERON STRP //TERN CCT" + end, true, "ALAR C1", true);
        expect("no cross streets", "EMERGENCY ALERT 01234 STRUC1 FIRE ALARM OPERATING 12 WATTLE RD PELICAN GROVE" + end, true, "STRU C1", true);
        expect("one cross street", "ALERT BANK2 ALARC1 FARMSTEAD INPUT - FRONT FOYER ENT 7 FARMSTEAD AV BANKSIA /STILTS RD" + end, true, "ALAR C1", true);
        expect("no number", "ALERT GULL1 NOSTC1 BOAT FIRE GULL HEADS RD GULL HEADS" + end, true, "NOST C1", true);
        expect("two suburbs", "ALERT 01234 RESCC1 * VEHICLE ACCIDENT - POSS PERSON TRAPPED GULL HEADS-PELICAN GROVE RD PELICAN GROVE" + end, true, "RESC C1", true);
        expect("corner", "ALERT BANK7 G&SC1 GRASS AND SCRUB FIRE - SPREADING CNR CURLEW BRIDGE RD/STILTS RD BANKSIA" + end, true, "G&S C1", true);
        expect("cut before the map page", "EMERGENCY ALERT 01234 STRUC1 FIRE ALARM OPERATING 12 WATTLE RD PELICAN GROVE /HERON ST", true, "STRU C1", false);
        expect("strike team", "ALERT STRIKE TEAM 0101 CODE 1 AAAAT1 BBBBFC ST0101 ASSEMBLE AT EASTCLIFF CFA STATION 56 IBIS ST EASTCLIFF /EGRET ST" + end, true, "-", true);
        expect("cancellation", "RE: EVENT F260100001 - CANCEL RESPONSE NOT REQUIRED", false, "-", false);
        expect("admin", "ADMIN Duty tankers for the week from midnight Sunday are Gull Heads, Eastcliff and Banksia. Duty Officer is A Person on 03 5550 0000.", false, "-", false);
        expect("hidden by Android", "Sensitive notification content hidden", false, "-", false);
        if (failed > 0) { System.out.println(failed + " failed"); System.exit(1); }
        System.out.println("all pass");
    }
}
