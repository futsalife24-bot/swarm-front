package com.melosalife24.swarmfront.launcher;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Bundle;
import android.widget.ImageView;

import androidx.browser.customtabs.CustomTabsSession;
import androidx.browser.customtabs.TrustedWebUtils;
import androidx.browser.trusted.splashscreens.SplashScreenParamKey;
import androidx.browser.trusted.splashscreens.SplashScreenVersion;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;

final class LaunchArtwork {
    private LaunchArtwork() {}

    // 認証後に公開ロゴだけを専用の場所から渡す。非対応や転送失敗でも起動先は変えない。
    static Bundle transfer(Context context, String browser, CustomTabsSession session) {
        try {
            if (!TrustedWebUtils.areSplashScreensSupported(context, browser, SplashScreenVersion.V1)) {
                return null;
            }
            File dir = new File(context.getCacheDir(), "launcher-art");
            if (!dir.isDirectory() && !dir.mkdir()) return null;
            File logo = new File(dir, "logo.png");
            Bitmap image = BitmapFactory.decodeResource(context.getResources(), R.drawable.logo);
            if (image == null) return null;
            try (FileOutputStream output = new FileOutputStream(logo)) {
                if (!image.compress(Bitmap.CompressFormat.PNG, 100, output)) return null;
            }
            if (!TrustedWebUtils.transferSplashImage(context, logo,
                    context.getPackageName() + ".art", browser, session)) return null;
            Bundle options = new Bundle();
            options.putString(SplashScreenParamKey.KEY_VERSION, SplashScreenVersion.V1);
            options.putInt(SplashScreenParamKey.KEY_BACKGROUND_COLOR, context.getColor(R.color.ink));
            options.putInt(SplashScreenParamKey.KEY_SCALE_TYPE, ImageView.ScaleType.CENTER.ordinal());
            options.putInt(SplashScreenParamKey.KEY_FADE_OUT_DURATION_MS, 450);
            return options;
        } catch (IOException | RuntimeException ignored) {
            return null;
        }
    }
}
