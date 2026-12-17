package in.rbu.eiadmin;

import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.Display;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.SystemBarStyle;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /** Upper bound for the native splash so a broken WebView can never hang launch. */
    private static final long SPLASH_MAX_MS = 2600;
    private static final long SPLASH_POLL_MS = 70;

    private volatile boolean webReady = false;
    private long startedAt;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        startedAt = SystemClock.uptimeMillis();
        // Keep the branded paper splash up until the WebView paints its own
        // matching boot emblem, then hand off seamlessly.
        SplashScreen splash = SplashScreen.installSplashScreen(this);
        splash.setKeepOnScreenCondition(
                () -> !webReady && SystemClock.uptimeMillis() - startedAt < SPLASH_MAX_MS);

        super.onCreate(savedInstanceState);

        // Explicit light style: dark icons on transparent bars over the light
        // paper header. The default auto style follows system dark mode and
        // forced white icons (invisible on paper) when the phone is in
        // night mode, overriding windowLightStatusBar theme attributes.
        EdgeToEdge.enable(
                this,
                SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT),
                SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT));
        applyMaxRefreshRate();
        applyLightSystemBars();
        // Re-apply after Capacitor init/splash theme switching, which can
        // reset system bar appearance.
        getWindow().getDecorView().post(this::applyLightSystemBars);
        getWindow().getDecorView().postDelayed(this::applyLightSystemBars, 2000);
        getWindow().getDecorView().postDelayed(this::applyMaxRefreshRate, 1200);
        watchWebReady();
    }

    @Override
    public void onResume() {
        super.onResume();
        // Some ROMs reset the display mode after a resume or rotation; ask for
        // the highest supported refresh rate again.
        applyMaxRefreshRate();
    }

    /**
     * Request the highest refresh rate the panel offers at the current
     * resolution (e.g. 120Hz on a 1080x2400 panel) so scrolling and the
     * spring animations run at the screen's maximum capability.
     */
    @SuppressWarnings("deprecation")
    private void applyMaxRefreshRate() {
        try {
            Window window = getWindow();
            if (window == null) return;
            Display display =
                    Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                            ? getDisplay()
                            : window.getWindowManager().getDefaultDisplay();
            if (display == null) return;
            Display.Mode[] modes = display.getSupportedModes();
            if (modes == null || modes.length == 0) return;
            Display.Mode current = display.getMode();
            Display.Mode best = null;

            // Prefer modes matching the active resolution so the UI never
            // changes pixel dimensions just to chase a refresh rate.
            if (current != null) {
                for (Display.Mode mode : modes) {
                    if (mode.getPhysicalWidth() != current.getPhysicalWidth()
                            || mode.getPhysicalHeight() != current.getPhysicalHeight()) {
                        continue;
                    }
                    if (best == null || mode.getRefreshRate() > best.getRefreshRate() + 0.01f) {
                        best = mode;
                    }
                }
            }
            if (best == null) {
                for (Display.Mode mode : modes) {
                    if (best == null || mode.getRefreshRate() > best.getRefreshRate() + 0.01f) {
                        best = mode;
                    }
                }
            }
            if (best == null) return;

            WindowManager.LayoutParams lp = window.getAttributes();
            boolean changed = false;
            if (lp.preferredDisplayModeId != best.getModeId()) {
                lp.preferredDisplayModeId = best.getModeId();
                changed = true;
            }
            if (Math.abs(lp.preferredRefreshRate - best.getRefreshRate()) > 0.01f) {
                lp.preferredRefreshRate = best.getRefreshRate();
                changed = true;
            }
            if (changed) window.setAttributes(lp);
        } catch (Exception ignored) {
            // Refresh-rate hints are best-effort; never disrupt launch.
        }
    }

    /** Poll (bounded) for the web boot handshake flag set after first paint. */
    private void watchWebReady() {
        final WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView == null) {
            webReady = true;
            return;
        }
        final long deadline = startedAt + SPLASH_MAX_MS;
        final Runnable[] check =
                new Runnable[1];
        check[0] =
                () -> {
                    if (webReady || SystemClock.uptimeMillis() >= deadline) {
                        webReady = true;
                        return;
                    }
                    try {
                        webView.evaluateJavascript(
                                "window.__EI_READY__ === true",
                                value -> {
                                    if ("true".equals(value)) {
                                        webReady = true;
                                    } else if (SystemClock.uptimeMillis() < deadline) {
                                        webView.postDelayed(check[0], SPLASH_POLL_MS);
                                    } else {
                                        webReady = true;
                                    }
                                });
                    } catch (Exception e) {
                        webReady = true;
                    }
                };
        webView.postDelayed(check[0], SPLASH_POLL_MS);
    }

    private void applyLightSystemBars() {
        WindowInsetsControllerCompat controller =
                new WindowInsetsControllerCompat(getWindow(), getWindow().getDecorView());
        controller.setAppearanceLightStatusBars(true);
        controller.setAppearanceLightNavigationBars(true);
    }
}
