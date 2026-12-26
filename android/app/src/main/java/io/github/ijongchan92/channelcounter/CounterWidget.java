package io.github.ijongchan92.channelcounter;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.text.format.DateFormat;
import android.widget.RemoteViews;
import java.text.NumberFormat;
import java.time.LocalDate;
import java.util.Date;
import java.util.Locale;

public class CounterWidget extends AppWidgetProvider {
    static final String REFRESH = "io.github.ijongchan92.channelcounter.REFRESH";
    static final Uri WEB = Uri.parse("https://ijongchan92.github.io/channel-counter/");

    @Override public void onReceive(Context c, Intent i) {
        super.onReceive(c, i);
        if (REFRESH.equals(i.getAction())) refreshLater(c);
    }
    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        RefreshJob.start(c);
        refreshLater(c);
    }
    @Override public void onDisabled(Context c) { RefreshJob.stop(c); }

    private void refreshLater(Context c) {
        show(c, Counter.connected(c));
        PendingResult pending = goAsync();
        new Thread(() -> {
            try { refreshNow(c); } finally { if (pending != null) pending.finish(); }
        }).start();
    }

    static void refreshNow(Context c) {
        Counter.refresh(c, LocalDate.now(), System.currentTimeMillis());
        show(c, false);
    }

    static void show(Context c, boolean loading) {
        AppWidgetManager.getInstance(c).updateAppWidget(new ComponentName(c, CounterWidget.class), views(c, loading));
    }

    static RemoteViews views(Context c, boolean loading) {
        SharedPreferences p = Counter.prefs(c);
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
        boolean connected = Counter.connected(c);
        boolean today = LocalDate.now().toString().equals(p.getString("day", ""));
        long at = p.getLong("at", 0);
        String error = p.getString("error", null);
        v.setTextViewText(R.id.title, connected ? p.getString("title", "") : c.getString(R.string.not_connected));
        v.setTextViewText(R.id.status, loading ? "확인 중" : error != null ? error : at == 0 ? "" : time(c, at, today));
        number(v, R.id.views, R.id.views_delta, p, "views", at, today);
        number(v, R.id.subs, R.id.subs_delta, p, "subs", at, today);

        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        Intent open = connected ? new Intent(Intent.ACTION_VIEW, WEB) : new Intent(c, MainActivity.class);
        v.setOnClickPendingIntent(android.R.id.background, PendingIntent.getActivity(c, connected ? 1 : 0, open, flags));
        v.setOnClickPendingIntent(R.id.refresh, PendingIntent.getBroadcast(c, 0, new Intent(c, CounterWidget.class).setAction(REFRESH), flags));
        return v;
    }

    private static String time(Context c, long at, boolean today) {
        String t = DateFormat.getTimeFormat(c).format(new Date(at));
        return today ? t : DateFormat.format("M/d ", at) + t;
    }

    private static void number(RemoteViews v, int id, int deltaId, SharedPreferences p, String name, long at, boolean today) {
        long now = p.getLong(name, Counter.NONE), base = p.getLong(name + "0", Counter.NONE);
        NumberFormat f = NumberFormat.getIntegerInstance(Locale.KOREA);
        v.setTextViewText(id, at == 0 ? "–" : now == Counter.NONE ? "비공개" : f.format(now));
        long d = now - base;
        boolean known = at != 0 && now != Counter.NONE && base != Counter.NONE && today;
        v.setTextViewText(deltaId, !known ? "" : "오늘 " + (d < 0 ? "-" : "+") + f.format(Math.abs(d)));
    }
}
