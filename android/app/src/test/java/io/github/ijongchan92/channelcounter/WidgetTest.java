package io.github.ijongchan92.channelcounter;

import static org.junit.Assert.*;

import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.net.Uri;
import android.text.Layout;
import android.util.Base64;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.TextView;
import java.io.FileOutputStream;
import java.io.IOException;
import java.time.LocalDate;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;

@RunWith(RobolectricTestRunner.class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = 34, qualifiers = "ko-w411dp-h891dp-xxhdpi")
public class WidgetTest {
    static final String ID = "UCaaaaaaaaaaaaaaaaaaaaaa";
    final Context c = RuntimeEnvironment.getApplication();
    final LocalDate day = LocalDate.now();
    final long now = System.currentTimeMillis();

    static void reply(long views, long subs, boolean hidden) {
        Counter.http = u -> new Counter.Reply(200, "{\"items\":[{\"snippet\":{\"title\":\"예시 채널\"},\"statistics\":{\"viewCount\":\"" + views
            + "\",\"subscriberCount\":\"" + subs + "\",\"hiddenSubscriberCount\":" + hidden + "}}]}");
    }
    @Before public void setUp() { Counter.connect(c, ID, "예시 채널", "KEY"); }

    View widget(int w, int h) {
        FrameLayout parent = new FrameLayout(c);
        View v = CounterWidget.views(c, false).apply(c, parent);
        float d = c.getResources().getDisplayMetrics().density;
        for (int i = 0; i < 2; i++) { // 두 번째는 글자 크기 자동 맞춤이 끝난 뒤
            v.measure(View.MeasureSpec.makeMeasureSpec((int) (w * d), View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec((int) (h * d), View.MeasureSpec.EXACTLY));
            v.layout(0, 0, v.getMeasuredWidth(), v.getMeasuredHeight());
        }
        return v;
    }
    static String text(View v, int id) { return ((TextView) v.findViewById(id)).getText().toString(); }
    static void whole(View v, int... ids) {
        for (int id : ids) {
            TextView t = v.findViewById(id);
            Layout l = t.getLayout();
            assertTrue(t.getText() + " 잘림", l.getLineWidth(0) <= t.getWidth() - t.getPaddingLeft() - t.getPaddingRight() + 1 && l.getEllipsisCount(0) == 0);
            assertTrue(t.getText() + " 세로 잘림", t.getHeight() >= l.getLineBottom(0) - 1 && t.getBottom() <= ((View) t.getParent()).getHeight());
        }
    }
    void save(View v, String name) throws IOException {
        String dir = System.getenv("SHOTS");
        if (dir == null) return;
        Bitmap b = Bitmap.createBitmap(v.getWidth(), v.getHeight(), Bitmap.Config.ARGB_8888);
        v.draw(new Canvas(b));
        try (FileOutputStream o = new FileOutputStream(dir + "/" + name + ".png")) { b.compress(Bitmap.CompressFormat.PNG, 100, o); }
    }

    @Test public void showsNumbersAndTodayDelta() throws Exception {
        reply(1234567, 12300, false); assertTrue(Counter.refresh(c, day, now));
        reply(1235771, 12400, false); assertTrue(Counter.refresh(c, day, now));
        View v = widget(330, 120);
        assertEquals("1,235,771", text(v, R.id.views)); assertEquals("오늘 +1,204", text(v, R.id.views_delta));
        assertEquals("12,400", text(v, R.id.subs)); assertEquals("오늘 +100", text(v, R.id.subs_delta));
        whole(v, R.id.views, R.id.views_delta, R.id.subs, R.id.subs_delta); save(v, "widget");
        v = widget(180, 110); whole(v, R.id.views, R.id.views_delta, R.id.subs, R.id.subs_delta); save(v, "widget-small");
        v = widget(330, 200); whole(v, R.id.views, R.id.views_delta, R.id.subs, R.id.subs_delta); save(v, "widget-tall");
        reply(1234567890L, 1230000, false); Counter.refresh(c, day, now);
        v = widget(180, 110); whole(v, R.id.views, R.id.subs);
    }
    @Test @Config(qualifiers = "+night") public void dark() throws Exception {
        reply(1234567, 12300, false); Counter.refresh(c, day, now); save(widget(330, 120), "widget-dark");
    }
    @Test public void nextDayResetsBaseline() {
        reply(10, 1, false); Counter.refresh(c, day.minusDays(1), now);
        reply(20, 1, false); Counter.refresh(c, day.minusDays(1), now);
        assertEquals("어제 증가량을 오늘로 보이면 안 됨", "", text(widget(330, 120), R.id.views_delta));
        reply(30, 1, false); Counter.refresh(c, day, now);
        assertEquals("오늘 +0", text(widget(330, 120), R.id.views_delta));
    }
    @Test public void hiddenSubscribersAreNotANumber() {
        reply(10, 0, true); Counter.refresh(c, day, now);
        assertEquals("비공개", text(widget(330, 120), R.id.subs)); assertEquals("", text(widget(330, 120), R.id.subs_delta));
    }
    @Test public void failureKeepsNumbersAndRecovers() {
        reply(10, 1, false); Counter.refresh(c, day, now);
        Counter.http = u -> { throw new IOException("x"); };
        assertFalse(Counter.refresh(c, day, now));
        assertEquals("10", text(widget(330, 120), R.id.views)); assertEquals("인터넷 연결 안 됨", text(widget(330, 120), R.id.status));
        Counter.http = u -> new Counter.Reply(400, "{\"error\":{\"details\":[{\"reason\":\"API_KEY_INVALID\"}]}}");
        Counter.refresh(c, day, now); assertEquals("API 키 오류", text(widget(330, 120), R.id.status));
        reply(11, 1, false); Counter.refresh(c, day, now); assertNotEquals("API 키 오류", text(widget(330, 120), R.id.status));
    }
    @Test public void webLinkAsksBeforeConnecting() {
        Counter.prefs(c).edit().clear().commit();
        reply(5, 1, false);
        String code = Base64.encodeToString(("{\"id\":\"" + ID + "\",\"title\":\"예시 채널\",\"key\":\"K2\"}").getBytes(java.nio.charset.StandardCharsets.UTF_8), Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
        MainActivity a = Robolectric.buildActivity(MainActivity.class, new Intent(Intent.ACTION_VIEW, Uri.parse("channelcounter://connect")).putExtra("code", code)).setup().get();
        assertFalse(Counter.connected(c));
        assertTrue(text(a.getWindow().getDecorView(), R.id.message).contains("예시 채널"));
        a.findViewById(R.id.connect).performClick();
        assertEquals("K2", Counter.prefs(c).getString("key", ""));
    }
    @Test public void badCodeIsRefused() {
        Counter.prefs(c).edit().clear().commit();
        MainActivity a = Robolectric.buildActivity(MainActivity.class, new Intent(Intent.ACTION_VIEW).putExtra("code", "%%%")).setup().get();
        assertTrue(text(a.getWindow().getDecorView(), R.id.message).contains("올바르지"));
        assertEquals(View.GONE, a.findViewById(R.id.connect).getVisibility());
    }
}
