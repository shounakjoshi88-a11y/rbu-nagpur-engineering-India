package in.rbu.eiadmin;

import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.Display;
import android.view.Window;
import android.view.WindowManager;
import androidx.activity.EdgeToEdge;
import androidx.activity.SystemBarStyle;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Paper field + round EI mark splash. It dismisses on the first drawn
        // frame and hands off to the WebView Paper Dash boot stage, which
        // starts on the same paper tone and sails the boat in before revealing
        // the app.
        SplashScreen.installSplashScreen(this);

        // Local Capacitor plugin: downloads release APKs from GitHub Releases
        // and opens Android's package installer from inside the app.
        registerPlugin(AppUpdaterPlugin.class);

        // Local Capacitor plugin: Android Credential Manager Google sign-in
        // sheet returning an ID token to the web layer.
        registerPlugin(GoogleCredentialPlugin.class);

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

    private void applyLightSystemBars() {
        WindowInsetsControllerCompat controller =
                new WindowInsetsControllerCompat(getWindow(), getWindow().getDecorView());
        controller.setAppearanceLightStatusBars(true);
        controller.setAppearanceLightNavigationBars(true);
    }
}
