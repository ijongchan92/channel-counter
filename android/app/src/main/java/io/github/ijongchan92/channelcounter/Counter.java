package io.github.ijongchan92.channelcounter;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** 연결 정보와 마지막 수치를 저장하고, YouTube에서 새 수치를 받는다. */
final class Counter {
    static final long NONE = -1; // 비공개이거나 아직 없음

    interface Http { Reply get(String url) throws IOException; }
    static final class Reply {
        final int status; final String body;
        Reply(int status, String body) { this.status = status; this.body = body; }
    }
    static final class Failure extends Exception {
        Failure(String message) { super(message); }
    }

    static Http http = Counter::request;

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("counter", Context.MODE_PRIVATE);
    }
    static boolean connected(Context c) { return prefs(c).contains("key"); }

    static synchronized void connect(Context c, String id, String title, String key) {
        prefs(c).edit().clear().putString("id", id).putString("title", title).putString("key", key).apply();
    }

    /** 새 수치를 저장한다. 실패하면 이전 수치는 그대로 두고 이유만 남긴다. */
    static synchronized boolean refresh(Context c, LocalDate today, long now) {
        SharedPreferences p = prefs(c);
        if (!connected(c)) return false;
        SharedPreferences.Editor e = p.edit();
        try {
            JSONObject ch = fetch(p.getString("id", ""), p.getString("key", ""));
            JSONObject s = ch.getJSONObject("statistics");
            long views = s.optLong("viewCount", NONE);
            long subs = s.optBoolean("hiddenSubscriberCount") ? NONE : s.optLong("subscriberCount", NONE);
            boolean sameDay = today.toString().equals(p.getString("day", ""));
            e.putString("title", ch.getJSONObject("snippet").getString("title"))
                .putLong("views", views).putLong("subs", subs).putLong("at", now).remove("error")
                .putString("day", today.toString())
                .putLong("views0", sameDay && p.getLong("views0", NONE) != NONE ? p.getLong("views0", NONE) : views)
                .putLong("subs0", sameDay && p.getLong("subs0", NONE) != NONE ? p.getLong("subs0", NONE) : subs)
                .apply();
            return true;
        } catch (Failure f) {
            e.putString("error", f.getMessage()).apply();
        } catch (IOException f) {
            e.putString("error", "인터넷 연결 안 됨").apply();
        } catch (JSONException f) {
            e.putString("error", "응답 오류").apply();
        }
        return false;
    }

    private static JSONObject fetch(String id, String key) throws IOException, JSONException, Failure {
        Reply r = http.get("https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&id="
            + URLEncoder.encode(id, "UTF-8") + "&key=" + URLEncoder.encode(key, "UTF-8"));
        if (r.status != 200) throw new Failure(explain(r));
        JSONArray items = new JSONObject(r.body).optJSONArray("items");
        if (items == null || items.length() == 0) throw new Failure("채널 없음");
        return items.getJSONObject(0);
    }

    private static String explain(Reply r) {
        if (r.body.contains("API_KEY_INVALID") || r.body.contains("keyInvalid")) return "API 키 오류";
        if (r.body.contains("API_KEY_HTTP_REFERRER_BLOCKED")) return "키의 웹사이트 제한 때문에 막힘";
        if (r.body.contains("quotaExceeded") || r.body.contains("rateLimitExceeded")) return "오늘 한도 초과";
        return "YouTube 오류 " + r.status;
    }

    private static Reply request(String url) throws IOException {
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
        h.setConnectTimeout(4000);
        h.setReadTimeout(4000);
        try {
            int status = h.getResponseCode();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            try (InputStream in = status < 400 ? h.getInputStream() : h.getErrorStream()) {
                byte[] buf = new byte[8192];
                for (int n; in != null && (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
            }
            return new Reply(status, new String(out.toByteArray(), StandardCharsets.UTF_8));
        } finally {
            h.disconnect();
        }
    }
}
