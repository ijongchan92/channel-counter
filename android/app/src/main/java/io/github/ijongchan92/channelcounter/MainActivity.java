package io.github.ijongchan92.channelcounter;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ComponentName;
import android.content.Intent;
import android.os.Bundle;
import android.util.Base64;
import android.view.View;
import android.widget.TextView;
import java.nio.charset.StandardCharsets;
import org.json.JSONException;
import org.json.JSONObject;

/** 채널 카운터 웹앱에서 넘어온 연결 정보를 확인받고 저장한다. */
public class MainActivity extends Activity {
    private String id, title, key; // 아직 확인받지 않은 연결 정보

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        setContentView(R.layout.main);
        findViewById(R.id.connect).setOnClickListener(v -> connect());
        findViewById(R.id.add_widget).setOnClickListener(v -> addWidget());
        findViewById(R.id.open_web).setOnClickListener(v -> openWeb());
        findViewById(R.id.paste).setOnClickListener(v -> paste());
        receive(getIntent());
    }
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); receive(i); }

    private void receive(Intent i) {
        String code = Intent.ACTION_VIEW.equals(i.getAction()) ? i.getStringExtra("code") : null;
        if (code != null) offer(code); else show(null);
    }

    /** 다른 웹사이트도 이 화면을 열 수 있으므로 바로 저장하지 않고 채널 이름을 보여주고 묻는다. */
    private void offer(String code) {
        id = title = key = null;
        try {
            JSONObject o = new JSONObject(new String(Base64.decode(code.trim(), Base64.URL_SAFE), StandardCharsets.UTF_8));
            String i = o.getString("id"), k = o.getString("key"), t = o.getString("title");
            if (!i.matches("UC[\\w-]{22}") || k.isEmpty()) throw new JSONException("bad");
            id = i; key = k; title = t;
            show("「" + t + "」 채널을 위젯에 연결할까요?");
        } catch (JSONException | IllegalArgumentException e) {
            show("연결 코드가 올바르지 않습니다. 채널 카운터의 설정 화면에서 다시 시도해 주세요.");
        }
    }

    private void connect() {
        Counter.connect(this, id, title, key);
        id = title = key = null;
        show("연결 중입니다.");
        new Thread(() -> {
            CounterWidget.refreshNow(this);
            runOnUiThread(() -> show(null));
        }).start();
    }

    private void show(String text) {
        boolean connected = Counter.connected(this), asking = key != null;
        String error = Counter.prefs(this).getString("error", null);
        if (text == null) text = !connected
            ? "채널 카운터를 열어 설정을 누른 뒤 \"위젯 앱에 연결\"을 눌러 주세요."
            : "「" + Counter.prefs(this).getString("title", "") + "」 채널에 연결되어 있습니다."
                + (error != null ? "\n지금은 수치를 받지 못했습니다: " + error : "\n이제 홈 화면에 위젯을 추가하세요.");
        ((TextView) findViewById(R.id.message)).setText(text);
        visible(R.id.connect, asking);
        visible(R.id.add_widget, connected && !asking);
        visible(R.id.open_web, !asking);
        visible(R.id.paste, !asking);
    }
    private void visible(int view, boolean on) { findViewById(view).setVisibility(on ? View.VISIBLE : View.GONE); }

    private void addWidget() {
        AppWidgetManager m = getSystemService(AppWidgetManager.class);
        if (!m.isRequestPinAppWidgetSupported() || !m.requestPinAppWidget(new ComponentName(this, CounterWidget.class), null, null))
            show("홈 화면의 빈 곳을 길게 누르고 위젯에서 \"채널 위젯\"을 골라 주세요.");
    }
    private void openWeb() {
        try { startActivity(new Intent(Intent.ACTION_VIEW, CounterWidget.WEB)); }
        catch (ActivityNotFoundException e) { show("인터넷 브라우저를 찾지 못했습니다."); }
    }
    private void paste() {
        ClipData clip = getSystemService(ClipboardManager.class).getPrimaryClip();
        CharSequence text = clip == null || clip.getItemCount() == 0 ? null : clip.getItemAt(0).coerceToText(this);
        offer(text == null ? "" : text.toString());
    }
}
