import static org.junit.Assert.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import android.content.Context;
import android.content.Intent;
import android.content.pm.*;
import java.util.*;
import org.json.JSONObject;
import org.junit.*;
import org.mockito.ArgumentCaptor;
import org.mockito.MockedConstruction;
import uk.co.workingedge.*;

public class PluginCheck {
  PackageManager pm = mock(PackageManager.class);
  Context phone = mock(Context.class);
  List<ResolveInfo> geoApps = new ArrayList<>();

  void install(String pkg, String label, boolean opensGeoLinks) throws Exception {
    ApplicationInfo info = mock(ApplicationInfo.class);
    info.packageName = pkg;
    info.enabled = true;
    doReturn(mock(PackageInfo.class)).when(pm).getPackageInfo(eq(pkg), anyInt());
    doReturn(info).when(pm).getApplicationInfo(eq(pkg), anyInt());
    doReturn(label).when(pm).getApplicationLabel(info);
    if (opensGeoLinks) {
      ResolveInfo r = mock(ResolveInfo.class);
      r.activityInfo = mock(ActivityInfo.class);
      r.activityInfo.packageName = pkg;
      geoApps.add(r);
    }
  }

  /** Google Maps and Organic Maps installed, Waze not, plus an app that has nothing to do with maps. */
  @Before public void phone() throws Exception {
    when(phone.getPackageManager()).thenReturn(pm);
    when(pm.getPackageInfo(anyString(), anyInt())).thenThrow(new PackageManager.NameNotFoundException());
    // Android answers only the question the plugin asks: which apps open a geo: link?
    when(pm.queryIntentActivities(argThat(i -> i != null && "geo".equals(i.getScheme())), anyInt())).thenReturn(geoApps);
    install("com.google.android.apps.maps", "Maps", true);
    install("app.organicmaps", "Organic Maps", true);
    install("org.example.notmaps", "Not a map app", false);
  }

  LaunchNavigator plugin() throws Exception {
    // The plugin's web client only looks up addresses, which this check never does. It can't start off a phone.
    try (MockedConstruction<?> web = mockConstruction(okhttp3.OkHttpClient.class)) {
      return new LaunchNavigator(phone, mock(ILogger.class));
    }
  }

  @Test public void availableAppsIncludesAppsThatOpenGeoLinks() throws Exception {
    JSONObject apps = plugin().getAvailableApps();
    System.out.println("availableApps: " + apps);
    assertTrue(apps.getBoolean("google_maps"));
    assertFalse(apps.getBoolean("waze"));
    assertTrue("a geo: app is reported by package name", apps.getBoolean("app.organicmaps"));
    assertFalse(apps.has("org.example.notmaps"));
    assertFalse("GEO itself is not reported", apps.has("geo"));
  }

  Intent navigate(String target) throws Exception {
    JSONObject p = new JSONObject().put("app", target).put("dType", "pos").put("dest", "[-37.8136,144.9631]");
    for (String k : new String[] {"destNickname", "sType", "start", "startNickname", "transportMode", "launchMode", "extras"}) p.put(k, "null");
    assertNull(plugin().navigate(p));
    ArgumentCaptor<Intent> opened = ArgumentCaptor.forClass(Intent.class);
    verify(phone).startActivity(opened.capture());
    return opened.getValue();
  }

  @Test public void geoOptionLeavesTheChoiceToAndroid() throws Exception {
    Intent i = navigate("geo");
    System.out.println("GEO opens: " + i.getDataString() + ", app named: " + i.getPackage());
    assertEquals("geo:-37.8136,144.9631?q=-37.8136,144.9631", i.getDataString());
    assertNull("no app named, so Android asks or uses the person's default", i.getPackage());
  }

  @Test public void aGeoAppCanAlsoBeOpenedDirectly() throws Exception {
    assertEquals("app.organicmaps", navigate("app.organicmaps").getPackage());
  }
}
