package com.kactstar.smsgateway;

import android.Manifest;
import android.app.Activity;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.text.InputType;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;

public final class MainActivity extends Activity {
    private EditText token;
    private TextView status;
    private final android.content.SharedPreferences.OnSharedPreferenceChangeListener listener =
        (preferences, key) -> { if ("status".equals(key)) showStatus(); };

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        int pad = Math.round(24 * getResources().getDisplayMetrics().density);
        layout.setOnApplyWindowInsetsListener((view, insets) -> {
            view.setPadding(pad + insets.getSystemWindowInsetLeft(), pad + insets.getSystemWindowInsetTop(),
                pad + insets.getSystemWindowInsetRight(), pad + insets.getSystemWindowInsetBottom());
            return insets;
        });
        layout.setLayoutParams(new ViewGroup.LayoutParams(-1, -1));
        TextView title = new TextView(this);
        title.setText("아카데미 문자 발송");
        title.setTextSize(24);
        layout.addView(title);
        TextView description = new TextView(this);
        description.setText("이 폰의 기본 문자 회선을 사용합니다. 백그라운드 확인은 약 15분 간격이며 안드로이드 상태에 따라 지연될 수 있습니다.");
        layout.addView(description);
        token = new EditText(this);
        token.setSingleLine(true);
        token.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        token.setHint("발송폰 연결 코드");
        layout.addView(token);
        Button start = new Button(this);
        start.setText("연결 · 지금 대기 문자 확인");
        start.setOnClickListener(v -> start());
        layout.addView(start);
        Button stop = new Button(this);
        stop.setText("자동 확인 중지");
        stop.setOnClickListener(v -> {
            DispatchService.preferences(this).edit().putBoolean("enabled", false).putString("status", "자동 확인을 중지했습니다.").apply();
            getSystemService(JobScheduler.class).cancelAll();
        });
        layout.addView(stop);
        Button website = new Button(this);
        website.setText("홈페이지에서 문자 작성하기");
        website.setOnClickListener(v -> startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse("https://www.kactstar.com/admin/messages"))));
        layout.addView(website);
        status = new TextView(this);
        layout.addView(status);
        android.widget.ScrollView scroll = new android.widget.ScrollView(this);
        scroll.addView(layout);
        setContentView(scroll);
        DispatchService.preferences(this).registerOnSharedPreferenceChangeListener(listener);
        showStatus();
    }

    private void showStatus() {
        status.setText(DispatchService.preferences(this).getString("status", "연결 코드와 문자 전송 권한이 필요합니다."));
    }

    private void start() {
        String value = token.getText().toString().trim();
        if (!value.isEmpty()) {
            if (!value.matches("[a-zA-Z0-9_-]{32,128}")) {
                status.setText("연결 코드를 확인해주세요.");
                return;
            }
            DispatchService.preferences(this).edit().putString("token", value).commit();
            token.setText("");
        }
        if (!DispatchService.preferences(this).contains("token")) {
            status.setText("연결 코드를 입력해주세요.");
            return;
        }
        if (checkSelfPermission(Manifest.permission.SEND_SMS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.SEND_SMS}, 1);
            return;
        }
        schedule();
    }

    @Override public void onRequestPermissionsResult(int request, String[] permissions, int[] grants) {
        super.onRequestPermissionsResult(request, permissions, grants);
        if (request == 1 && grants.length > 0 && grants[0] == PackageManager.PERMISSION_GRANTED) schedule();
        else status.setText("문자 발송 권한을 허용해야 연결할 수 있습니다.");
    }

    private void schedule() {
        DispatchService.preferences(this).edit().putBoolean("enabled", true).putString("status", "홈페이지에 연결하고 있습니다…").commit();
        JobScheduler scheduler = getSystemService(JobScheduler.class);
        ComponentName service = new ComponentName(this, DispatchService.class);
        scheduler.schedule(new JobInfo.Builder(10, service).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).setPeriodic(15 * 60_000L).build());
        scheduler.schedule(new JobInfo.Builder(11, service).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setMinimumLatency(1).build());
    }

    @Override protected void onDestroy() {
        DispatchService.preferences(this).unregisterOnSharedPreferenceChangeListener(listener);
        super.onDestroy();
    }
}
