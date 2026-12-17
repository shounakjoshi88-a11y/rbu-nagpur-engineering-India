package in.rbu.eiadmin;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Downloads an EI Admin release APK from this repository's GitHub Releases and
 * hands it to Android's package installer. Kept in the app (instead of opening
 * a browser) so the download happens inside EI Admin and the install prompt
 * appears straight away.
 */
@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {

    private static final String ALLOWED_REPO_PATH =
            "/shounakjoshi88-a11y/rbu-nagpur-engineering-India/releases/download/";

    private final AtomicBoolean downloading = new AtomicBoolean(false);

    private boolean canInstallPackages(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true;
        return context.getPackageManager().canRequestPackageInstalls();
    }

    private boolean isAllowedReleaseUrl(String raw) {
        if (raw == null) return false;
        try {
            Uri uri = Uri.parse(raw);
            if (!"https".equalsIgnoreCase(uri.getScheme())) return false;
            if (!"github.com".equalsIgnoreCase(uri.getHost())) return false;
            String path = uri.getPath();
            return path != null
                    && path.startsWith(ALLOWED_REPO_PATH)
                    && path.toLowerCase(Locale.US).endsWith(".apk");
        } catch (Exception e) {
            return false;
        }
    }

    private void postToUi(Runnable action) {
        Activity activity = getActivity();
        if (activity != null) activity.runOnUiThread(action);
        else action.run();
    }

    @PluginMethod
    public void canInstall(PluginCall call) {
        JSObject result = new JSObject();
        result.put("granted", canInstallPackages(getContext()));
        call.resolve(result);
    }

    @PluginMethod
    public void downloadAndInstall(final PluginCall call) {
        final String url = call.getString("url");
        final String version = call.getString("version", "latest");
        if (!isAllowedReleaseUrl(url)) {
            call.reject("Invalid update URL");
            return;
        }
        final Context context = getContext();
        if (!canInstallPackages(context)) {
            final Activity activity = getActivity();
            if (activity == null) {
                call.reject("No activity available to open install settings");
                return;
            }
            activity.runOnUiThread(() -> {
                try {
                    Intent intent = new Intent(
                            Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                            Uri.parse("package:" + context.getPackageName()));
                    activity.startActivity(intent);
                    JSObject result = new JSObject();
                    result.put("status", "permission_required");
                    call.resolve(result);
                } catch (Exception e) {
                    call.reject("Could not open install permission settings", e);
                }
            });
            return;
        }
        if (!downloading.compareAndSet(false, true)) {
            call.reject("An update download is already in progress");
            return;
        }
        new Thread(
                () -> downloadAndOpenInstaller(call, context, url, version),
                "ei-admin-updater").start();
    }

    private void downloadAndOpenInstaller(
            final PluginCall call, final Context context, final String url, final String version) {
        File apkFile = null;
        HttpURLConnection connection = null;
        try {
            String safeVersion = version == null ? "latest" : version.replaceAll("[^A-Za-z0-9._-]", "_");
            if (safeVersion.isEmpty()) safeVersion = "latest";
            File updatesDir = new File(context.getCacheDir(), "updates");
            if (!updatesDir.exists() && !updatesDir.mkdirs()) {
                throw new IOException("Could not create update folder");
            }
            apkFile = new File(updatesDir, "ei-admin-" + safeVersion + ".apk");
            if (apkFile.exists() && !apkFile.delete()) {
                throw new IOException("Could not clear the previous download");
            }

            URL current = new URL(url);
            boolean downloaded = false;
            for (int hops = 0; hops <= 5; hops++) {
                connection = (HttpURLConnection) current.openConnection();
                connection.setInstanceFollowRedirects(false);
                connection.setConnectTimeout(20000);
                connection.setReadTimeout(60000);
                connection.setRequestProperty("User-Agent", "EI-Admin-Android");
                connection.setRequestProperty("Accept", "application/octet-stream");

                int code = connection.getResponseCode();
                if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                    String location = connection.getHeaderField("Location");
                    connection.disconnect();
                    connection = null;
                    if (location == null || location.isEmpty()) {
                        throw new IOException("Download redirect had no location");
                    }
                    URL next = new URL(current, location);
                    if (!"https".equalsIgnoreCase(next.getProtocol())) {
                        throw new IOException("Download redirect was not HTTPS");
                    }
                    String host = next.getHost() == null ? "" : next.getHost().toLowerCase(Locale.US);
                    boolean trustedHost = host.equals("github.com")
                            || host.equals("objects.githubusercontent.com")
                            || host.equals("release-assets.githubusercontent.com")
                            || host.endsWith(".githubusercontent.com");
                    if (!trustedHost) {
                        throw new IOException("Download redirected to an untrusted host");
                    }
                    current = next;
                    continue;
                }
                if (code != HttpURLConnection.HTTP_OK) {
                    throw new IOException("Download failed with HTTP " + code);
                }

                long total = connection.getContentLengthLong();
                long done = 0;
                long lastPercent = -1;
                byte[] buffer = new byte[16384];
                try (InputStream in = new BufferedInputStream(connection.getInputStream());
                        FileOutputStream out = new FileOutputStream(apkFile)) {
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        out.write(buffer, 0, read);
                        done += read;
                        if (total > 0) {
                            long percent = Math.min(100, (done * 100) / total);
                            if (percent != lastPercent) {
                                lastPercent = percent;
                                final int pct = (int) percent;
                                JSObject progress = new JSObject();
                                progress.put("percent", pct);
                                postToUi(() -> notifyListeners("downloadProgress", progress));
                            }
                        }
                    }
                    out.flush();
                }
                if (done <= 0) throw new IOException("Downloaded update was empty");
                if (total > 0 && done != total) {
                    throw new IOException("Update download was incomplete");
                }
                downloaded = true;
                break;
            }
            if (!downloaded) throw new IOException("Too many download redirects");
            connection.disconnect();
            connection = null;

            final File readyFile = apkFile;
            final String authority = context.getPackageName() + ".fileprovider";
            postToUi(() -> {
                try {
                    Activity activity = getActivity();
                    if (activity == null) {
                        call.reject("No activity available to open the installer");
                        return;
                    }
                    Uri apkUri = FileProvider.getUriForFile(context, authority, readyFile);
                    Intent intent = new Intent(Intent.ACTION_VIEW);
                    intent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                    intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                    activity.startActivity(intent);
                    JSObject result = new JSObject();
                    result.put("status", "installer_opened");
                    call.resolve(result);
                } catch (Exception e) {
                    call.reject("Could not open the installer: " + e.getMessage(), e);
                }
            });
        } catch (Exception e) {
            if (apkFile != null && apkFile.exists()) {
                //noinspection ResultOfMethodCallIgnored
                apkFile.delete();
            }
            postToUi(() -> call.reject(e.getMessage() == null ? "Update download failed" : e.getMessage(), e));
        } finally {
            if (connection != null) connection.disconnect();
            downloading.set(false);
        }
    }
}
