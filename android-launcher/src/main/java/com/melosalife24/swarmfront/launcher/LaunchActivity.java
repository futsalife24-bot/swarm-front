package com.melosalife24.swarmfront.launcher;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.widget.TextView;

import androidx.browser.customtabs.CustomTabsCallback;
import androidx.browser.customtabs.CustomTabsClient;
import androidx.browser.customtabs.CustomTabsService;
import androidx.browser.customtabs.CustomTabsServiceConnection;
import androidx.browser.customtabs.CustomTabsSession;
import androidx.browser.trusted.ScreenOrientation;
import androidx.browser.trusted.TrustedWebActivityDisplayMode;
import androidx.browser.trusted.TrustedWebActivityIntentBuilder;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

public final class LaunchActivity extends Activity {
    private static final String CHROME = "com.android.chrome";
    private static final int RELATION = CustomTabsService.RELATION_HANDLE_ALL_URLS;
    private static final int TIMEOUT_MS = 15000;

    private TextView message;
    private View retry;
    private Attempt current;
    private boolean opened;

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        opened = saved != null && saved.getBoolean("opened");
        setContentView(R.layout.launch);
        message = findViewById(R.id.message);
        retry = findViewById(R.id.retry);
        retry.setOnClickListener(v -> start());
        var bars = new WindowInsetsControllerCompat(getWindow(), getWindow().getDecorView());
        bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        bars.hide(WindowInsetsCompat.Type.systemBars());
    }

    @Override protected void onSaveInstanceState(Bundle out) {
        out.putBoolean("opened", opened);
        super.onSaveInstanceState(out);
    }

    @Override protected void onResume() {
        super.onResume();
        if (opened) finish();
        else if (retry.getVisibility() == View.GONE) start();
    }

    @Override protected void onPause() {
        // Chrome に渡したセッションは維持し、照合中に離れた場合だけ中止する。
        if (!opened && current != null) current.close();
        super.onPause();
    }

    @Override protected void onDestroy() {
        if (current != null) current.close();
        super.onDestroy();
    }

    private void start() {
        if (current != null || isFinishing()) return;
        retry.setVisibility(View.GONE);
        message.setText(R.string.opening);
        current = new Attempt();
        current.connect();
    }

    // 失敗後や他アプリへ移動した後に、前の照合結果で勝手に開かない。
    private final class Attempt extends CustomTabsServiceConnection {
        private final Uri origin = Uri.parse(getString(R.string.origin));
        private final Runnable timeout = () -> fail(R.string.not_verified);
        private boolean bound;
        private boolean preparing;
        private CustomTabsSession session;

        void connect() {
            try {
                bound = CustomTabsClient.bindCustomTabsService(LaunchActivity.this, CHROME, this);
            } catch (SecurityException ignored) {
                bound = false;
            }
            if (bound) message.postDelayed(timeout, TIMEOUT_MS);
            else fail(R.string.no_chrome);
        }

        @Override public void onCustomTabsServiceConnected(ComponentName name, CustomTabsClient client) {
            if (current != this) return;
            client.warmup(0);
            session = client.newSession(new CustomTabsCallback() {
                @Override public void onRelationshipValidationResult(
                        int relation, Uri site, boolean valid, Bundle extras) {
                    if (current != Attempt.this || preparing || relation != RELATION
                            || !origin.equals(site)) return;
                    if (!valid) {
                        fail(R.string.not_verified);
                        return;
                    }
                    preparing = true;
                    new Thread(() -> {
                        Bundle options = LaunchArtwork.transfer(getApplicationContext(), CHROME, session);
                        runOnUiThread(() -> launch(options));
                    }, "SwarmArtwork").start();
                }
            });
            if (session == null || !session.validateRelationship(RELATION, origin, null)) {
                fail(R.string.not_verified);
            }
        }

        private void launch(Bundle options) {
            if (current != this || opened || isFinishing()) return;
            // 起動元の URL や extras は使わない。検証済みの Chrome セッションで同じサイトの / を開く。
            try {
                var builder = new TrustedWebActivityIntentBuilder(Uri.parse(origin + "/"))
                    .setScreenOrientation(ScreenOrientation.LANDSCAPE)
                    .setDisplayMode(new TrustedWebActivityDisplayMode.ImmersiveMode(true,
                        WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES));
                if (options != null) builder.setSplashScreenParams(options);
                var activity = builder.build(session);
                activity.getIntent().addFlags(Intent.FLAG_ACTIVITY_NO_ANIMATION);
                activity.launchTrustedWebActivity(LaunchActivity.this);
                opened = true;
                message.removeCallbacks(timeout);
            } catch (ActivityNotFoundException | SecurityException e) {
                fail(R.string.no_chrome);
            }
        }

        @Override public void onServiceDisconnected(ComponentName name) { fail(R.string.no_chrome); }
        @Override public void onBindingDied(ComponentName name) { fail(R.string.no_chrome); }
        @Override public void onNullBinding(ComponentName name) { fail(R.string.no_chrome); }

        private void fail(int reason) {
            if (current != this || opened || isFinishing()) return;
            close();
            message.setText(reason);
            retry.setVisibility(View.VISIBLE);
        }

        void close() {
            current = null;
            message.removeCallbacks(timeout);
            if (bound) unbindService(this);
        }
    }
}
