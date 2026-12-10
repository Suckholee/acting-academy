package com.kactstar.smsgateway;

import android.Manifest;
import android.app.Activity;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.SystemClock;
import android.telephony.SmsManager;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import javax.net.ssl.HttpsURLConnection;

public final class DispatchService extends JobService {
    private static final String ENDPOINT = "https://www.kactstar.com/api/sms-device";
    private static final long RUN_MS = TimeUnit.MINUTES.toMillis(4);
    private static final long LIMIT_PAUSE_MS = TimeUnit.MINUTES.toMillis(30);
    private static final long SEGMENT_INTERVAL_MS = 2500;
    private static final int CONTINUATION_JOB = 12;
    private static final AtomicBoolean busy = new AtomicBoolean();
    private volatile boolean stopped;
    private volatile JobParameters activeJob;

    static SharedPreferences preferences(Context context) {
        return context.getSharedPreferences("gateway", MODE_PRIVATE);
    }

    @Override public boolean onStartJob(JobParameters params) {
        if (!busy.compareAndSet(false, true)) return false;
        activeJob = params;
        stopped = false;
        new Thread(() -> {
            boolean more = false;
            try { more = processQueue(); }
            catch (Exception error) { status("홈페이지에 연결하지 못했습니다. 다음 확인 때 다시 연결합니다."); }
            finally {
                if (!stopped) jobFinished(params, false);
                activeJob = null;
                busy.set(false);
            }
            if (more && running()) {
                getSystemService(JobScheduler.class).schedule(new JobInfo.Builder(CONTINUATION_JOB,
                    new ComponentName(this, DispatchService.class))
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setMinimumLatency(1000).build());
            }
        }, "academy-sms").start();
        return true;
    }

    @Override public boolean onStopJob(JobParameters params) {
        if (params == activeJob) stopped = true;
        return true;
    }

    private boolean processQueue() throws Exception {
        SharedPreferences prefs = preferences(this);
        String token = prefs.getString("token", "");
        if (token.isEmpty() || !running()) return false;
        flushReport(token, "pendingReport");
        flushReport(token, "pendingBatch");

        SmsManager sms = getSystemService(SmsManager.class);
        String state = "ready";
        if (checkSelfPermission(Manifest.permission.SEND_SMS) != PackageManager.PERMISSION_GRANTED) state = "no_permission";
        else if (sms == null || SmsManager.getDefaultSmsSubscriptionId() < 0) state = "no_sim";
        else if (System.currentTimeMillis() < prefs.getLong("limitedUntil", 0)) state = "limited";
        JSONObject heartbeat = heartbeat(token, state);
        if (!"ready".equals(state)) {
            status("limited".equals(state) ? "단말 또는 통신사 발송 제한으로 잠시 대기합니다."
                : "문자 권한과 기본 문자 발송 회선을 확인해주세요.");
            return false;
        }
        if (!heartbeat.optBoolean("enabled")) {
            status("홈페이지 연결 확인 · 자동 발송 꺼짐");
            return false;
        }

        long deadline = SystemClock.elapsedRealtime() + RUN_MS;
        int processed = 0;
        while (running() && SystemClock.elapsedRealtime() < deadline) {
            String batch = UUID.randomUUID().toString();
            JSONArray results = new JSONArray();
            JSONObject report = new JSONObject().put("action", "reportBatch").put("batch", batch).put("results", results);
            // Save the batch before asking the server to reserve any jobs.
            saveReport(report);
            JSONObject response = request(token, new JSONObject().put("action", "nextBatch").put("batch", batch));
            JSONArray jobs = response.optJSONArray("jobs");
            boolean wait = false;
            if (jobs != null) for (int i = 0; i < jobs.length() && running() && SystemClock.elapsedRealtime() < deadline; i++) {
                JSONObject job = jobs.getJSONObject(i);
                JSONObject result = new JSONObject().put("id", job.getLong("id")).put("status", "unknown");
                results.put(result);
                // If the process stops during a send, recover the report only. Untouched jobs can return to the queue.
                saveReport(report);
                SendResult outcome = send(sms, job, deadline);
                if ("pending".equals(outcome.status)) results.remove(results.length() - 1);
                else result.put("status", outcome.status);
                saveReport(report);
                if (!"pending".equals(outcome.status)) processed++;
                if (outcome.limited) {
                    prefs.edit().putLong("limitedUntil", System.currentTimeMillis() + LIMIT_PAUSE_MS).commit();
                    heartbeat(token, "limited");
                }
                if (outcome.pause) {
                    wait = true;
                    break;
                }
            }
            flushReport(token, "pendingBatch");
            if (wait) {
                status("일부 문자의 발송 상태를 확인해야 합니다. 나머지는 다음 확인 때 처리합니다.");
                return false;
            }
            if (!response.optBoolean("more")) {
                status(response.optBoolean("enabled") ? "연결됨 · 대기열 확인 완료 (" + processed + "건)"
                    : "홈페이지 연결 확인 · 자동 발송 꺼짐");
                return false;
            }
        }
        status("연결됨 · " + processed + "건 처리 · 다음 묶음을 확인합니다.");
        return true;
    }

    private JSONObject heartbeat(String token, String state) throws Exception {
        return request(token, new JSONObject().put("action", "heartbeat").put("state", state));
    }

    private boolean running() {
        return !stopped && preferences(this).getBoolean("enabled", false);
    }

    private static final class SendResult {
        final String status;
        final boolean pause;
        final boolean limited;

        SendResult(String status, boolean pause, boolean limited) {
            this.status = status;
            this.pause = pause;
            this.limited = limited;
        }
    }

    private SendResult send(SmsManager sms, JSONObject job, long deadline) throws Exception {
        JSONArray recipients = job.getJSONArray("recipients");
        ArrayList<String> parts = sms.divideMessage(job.getString("message"));
        if (recipients.length() == 0 || recipients.length() > 10 || parts.isEmpty() || parts.size() > 10) {
            return new SendResult("failed", false, false);
        }
        for (int i = 0; i < recipients.length(); i++) {
            if (!recipients.getString(i).matches("01[016789]\\d{7,8}")) return new SendResult("failed", false, false);
        }
        int accepted = 0;
        for (int i = 0; i < recipients.length(); i++) {
            if (!running() || SystemClock.elapsedRealtime() >= deadline) return new SendResult("unknown", true, false);
            SendResult recipient = sendRecipient(sms, recipients.getString(i), parts);
            if ("accepted".equals(recipient.status)) accepted++;
            else return new SendResult(accepted > 0 || (i + 1 < recipients.length() && !"pending".equals(recipient.status)) ? "unknown" : recipient.status,
                recipient.pause, recipient.limited);
        }
        return new SendResult("accepted", false, false);
    }

    private SendResult sendRecipient(SmsManager sms, String phone, ArrayList<String> parts) throws Exception {
        String action = getPackageName() + ".SENT." + UUID.randomUUID();
        CountDownLatch sent = new CountDownLatch(parts.size());
        AtomicInteger failures = new AtomicInteger();
        AtomicBoolean limited = new AtomicBoolean();
        AtomicBoolean unavailable = new AtomicBoolean();
        BroadcastReceiver receiver = new BroadcastReceiver() {
            @Override public void onReceive(Context context, Intent intent) {
                int code = getResultCode();
                if (code != Activity.RESULT_OK) failures.incrementAndGet();
                if (code == SmsManager.RESULT_ERROR_LIMIT_EXCEEDED) limited.set(true);
                if (code == SmsManager.RESULT_ERROR_NO_SERVICE || code == SmsManager.RESULT_ERROR_RADIO_OFF) unavailable.set(true);
                sent.countDown();
            }
        };
        IntentFilter filter = new IntentFilter(action);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(receiver, filter);
        long started = SystemClock.elapsedRealtime();
        try {
            ArrayList<PendingIntent> sentIntents = new ArrayList<>();
            for (int p = 0; p < parts.size(); p++) {
                Intent signal = new Intent(action).setPackage(getPackageName());
                sentIntents.add(PendingIntent.getBroadcast(this, p, signal, PendingIntent.FLAG_ONE_SHOT | PendingIntent.FLAG_IMMUTABLE));
            }
            sms.sendMultipartTextMessage(phone, null, parts, sentIntents, null);
            if (!sent.await(20, TimeUnit.SECONDS)) return new SendResult("unknown", true, limited.get());
            int failed = failures.get();
            if (failed == parts.size() && (limited.get() || unavailable.get())) {
                return new SendResult("pending", true, limited.get());
            }
            String status = failed == 0 ? "accepted" : failed == parts.size() ? "failed" : "unknown";
            return new SendResult(status, limited.get() || unavailable.get() || "unknown".equals(status), limited.get());
        } catch (RuntimeException error) {
            return new SendResult("unknown", true, false);
        } finally {
            unregisterReceiver(receiver);
            long delay = parts.size() * SEGMENT_INTERVAL_MS - (SystemClock.elapsedRealtime() - started);
            if (delay > 0 && running() && !limited.get() && !unavailable.get()) Thread.sleep(delay);
        }
    }

    private void saveReport(JSONObject report) {
        if (!preferences(this).edit().putString("pendingBatch", report.toString()).commit()) {
            throw new IllegalStateException("Could not save batch");
        }
    }

    private void flushReport(String token, String key) throws Exception {
        SharedPreferences prefs = preferences(this);
        String saved = prefs.getString(key, "");
        if (saved.isEmpty()) return;
        if (!request(token, new JSONObject(saved)).optBoolean("ok") || !prefs.edit().remove(key).commit()) {
            throw new IllegalStateException("Result acknowledgement failed");
        }
    }

    private JSONObject request(String token, JSONObject body) throws Exception {
        HttpsURLConnection connection = (HttpsURLConnection) new URL(ENDPOINT).openConnection();
        try {
            connection.setRequestMethod("POST");
            connection.setRequestProperty("Authorization", "Bearer " + token);
            connection.setRequestProperty("Content-Type", "application/json");
            connection.setConnectTimeout(8000);
            connection.setReadTimeout(8000);
            connection.setInstanceFollowRedirects(false);
            connection.setDoOutput(true);
            try (var out = connection.getOutputStream()) { out.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
            if (connection.getResponseCode() != 200) throw new IllegalStateException("Gateway unavailable");
            try (var in = connection.getInputStream(); var bytes = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[4096];
                for (int count; (count = in.read(buffer)) != -1;) {
                    if (bytes.size() + count > 65536) throw new IllegalStateException("Response too large");
                    bytes.write(buffer, 0, count);
                }
                return new JSONObject(new String(bytes.toByteArray(), StandardCharsets.UTF_8));
            }
        } finally { connection.disconnect(); }
    }

    private void status(String text) { preferences(this).edit().putString("status", text).apply(); }
}
