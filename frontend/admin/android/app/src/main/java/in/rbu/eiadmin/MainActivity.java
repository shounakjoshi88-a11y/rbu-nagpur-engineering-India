package in.rbu.eiadmin;

import android.graphics.Color;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.activity.SystemBarStyle;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Explicit light style: dark icons on transparent bars over the light
        // paper header. The default auto style follows system dark mode and
        // forced white icons (invisible on paper) when the phone is in
        // night mode, overriding windowLightStatusBar theme attributes.
        EdgeToEdge.enable(
                this,
                SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT),
                SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT));
        applyLightSystemBars();
        // Re-apply after Capacitor init/splash theme switching, which can
        // reset system bar appearance.
        getWindow().getDecorView().post(this::applyLightSystemBars);
        getWindow().getDecorView().postDelayed(this::applyLightSystemBars, 2000);
    }

    private void applyLightSystemBars() {
        WindowInsetsControllerCompat controller =
                new WindowInsetsControllerCompat(getWindow(), getWindow().getDecorView());
        controller.setAppearanceLightStatusBars(true);
        controller.setAppearanceLightNavigationBars(true);
    }
}
