package in.rbu.eiadmin;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInstaller;
import android.os.Build;

/**
 * Receives the result of an AppUpdaterPlugin PackageInstaller.Session commit.
 * STATUS_PENDING_USER_ACTION carries the system installer's confirmation
 * Intent, which this receiver launches; any later failure copies the cached
 * APK into public Downloads so the user can still finish the update from Files.
 */
public class InstallResultReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        if (!AppUpdaterPlugin.ACTION_INSTALL_RESULT.equals(intent.getAction())) return;

        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        String statusMessage = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);

        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirm = extractConfirmIntent(intent);
            if (confirm != null) {
                try {
                    confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    context.startActivity(confirm);
                } catch (Exception e) {
                    statusMessage = "Could not open the confirmation screen";
                }
            }
            AppUpdaterPlugin.deliverInstallResult(context, "confirm_required", null, statusMessage);
            return;
        }
        if (status == PackageInstaller.STATUS_SUCCESS) {
            AppUpdaterPlugin.deliverInstallResult(context, "success", null, null);
            return;
        }
        if (status == PackageInstaller.STATUS_FAILURE_ABORTED) {
            // The user backed out of the confirmation dialog; keep the pill.
            AppUpdaterPlugin.deliverInstallResult(context, "cancelled", null, null);
            return;
        }

        SharedPreferences prefs = context
                .getApplicationContext()
                .getSharedPreferences(AppUpdaterPlugin.PREFS_NAME, Context.MODE_PRIVATE);
        String saved = AppUpdaterPlugin.ensureSavedToDownloads(
                context,
                prefs.getString(AppUpdaterPlugin.PREF_CACHE_PATH, ""),
                prefs.getString(AppUpdaterPlugin.PREF_VERSION, "latest"));
        if (saved != null) {
            AppUpdaterPlugin.deliverInstallResult(context, "saved_to_downloads", saved, null);
        } else {
            AppUpdaterPlugin.deliverInstallResult(context, "failed", null, statusMessage);
        }
    }

    private static Intent extractConfirmIntent(Intent intent) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            try {
                Intent typed = intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent.class);
                if (typed != null) return typed;
            } catch (Exception ignored) {
                // fall through to the legacy accessor
            }
        }
        //noinspection deprecation
        return intent.getParcelableExtra(Intent.EXTRA_INTENT);
    }
}
