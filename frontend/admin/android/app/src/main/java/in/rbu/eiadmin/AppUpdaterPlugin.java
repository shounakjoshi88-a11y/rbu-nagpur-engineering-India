package in.rbu.eiadmin;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Downloads an EI Admin release APK from this repository's GitHub Releases and
 * hands it to Android's package installer. Kept in the app (instead of opening
 * a browser) so the download happens inside EI Admin and the install prompt
 * appears straight away.
 *
 * Install strategy is device-gated:
 * - vivo / iQOO: vivo's V-Appstore installer intercepts the legacy
 *   ACTION_VIEW package-archive intent and fails with "Check the APK". Those
 *   devices get a PackageInstaller.Session commit instead, with a copy of the
 *   APK saved to public Downloads as fallback.
 * - Every other manufacturer: the original FileProvider ACTION_VIEW handoff,
 *   unchanged, so devices that already update cleanly keep the same path.
 */
@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {

    private static final String ALLOWED_REPO_PATH =
            "/shounakjoshi88-a11y/rbu-nagpur-engineering-India/releases/download/";

    static final String ACTION_INSTALL_RESULT = "in.rbu.eiadmin.action.INSTALL_RESULT";
    static final String PREFS_NAME = "ei_admin_updater";
    static final String PREF_CACHE_PATH = "install_cache_path";
    static final String PREF_VERSION = "install_version";

    private static volatile AppUpdaterPlugin activeInstance;

    private final AtomicBoolean downloading = new AtomicBoolean(false);

    @Override
    public void load() {
        activeInstance = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (activeInstance == this) activeInstance = null;
        super.handleOnDestroy();
    }

    /** vivo and iQOO both run Funtouch/OriginOS and ship vivo's V-Appstore installer. */
    static boolean isVivoFamilyDevice() {
        String manufacturer = Build.MANUFACTURER == null ? "" : Build.MANUFACTURER.toLowerCase(Locale.US);
        String brand = Build.BRAND == null ? "" : Build.BRAND.toLowerCase(Locale.US);
        return manufacturer.contains("vivo")
                || manufacturer.contains("iqoo")
                || brand.contains("vivo")
                || brand.contains("iqoo");
    }

    /**
     * Update channel compiled into this APK: "vivo" for builds made with
     * -PupdateChannel=vivo, otherwise "stable". Each channel only follows its
     * own GitHub release tags.
     */
    static String updateChannel(Context context) {
        try {
            int id = context
                    .getResources()
                    .getIdentifier("update_channel", "string", context.getPackageName());
            if (id != 0) {
                String value = context.getString(id);
                if (value != null && "vivo".equalsIgnoreCase(value.trim())) return "vivo";
            }
        } catch (Exception ignored) {
            // fall through to stable
        }
        return "stable";
    }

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

    /** Called by InstallResultReceiver to forward a PackageInstaller session update to JS. */
    static void deliverInstallResult(Context context, String status, String path, String message) {
        if (context == null || status == null) return;
        final AppUpdaterPlugin plugin = activeInstance;
        if (plugin == null) return;
        final JSObject event = new JSObject();
        event.put("status", status);
        if (path != null && !path.isEmpty()) event.put("path", path);
        if (message != null && !message.isEmpty()) event.put("message", message);
        Activity activity = plugin.getActivity();
        Runnable send = () -> plugin.notifyListeners("installResult", event);
        if (activity != null) activity.runOnUiThread(send);
        else send.run();
    }

    private static String safeVersionName(String version) {
        String safe = version == null ? "latest" : version.replaceAll("[^A-Za-z0-9._-]", "_");
        return safe.isEmpty() ? "latest" : safe;
    }

    /**
     * Copies a downloaded update APK into public Downloads (MediaStore, API 29+)
     * so the user can open it from Files or Downloads if vivo's system installer
     * declines the session. Returns the user-visible relative path, or null.
     */
    static String ensureSavedToDownloads(Context context, String cacheFilePath, String version) {
        if (context == null || cacheFilePath == null || cacheFilePath.isEmpty()) return null;
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return null;
        File source = new File(cacheFilePath);
        if (!source.isFile() || source.length() <= 0) return null;
        String fileName = "ei-admin-" + safeVersionName(version) + ".apk";
        ContentResolver resolver = context.getContentResolver();
        Uri uri = null;
        try {
            ContentValues values = new ContentValues();
            values.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
            values.put(MediaStore.Downloads.MIME_TYPE, "application/vnd.android.package-archive");
            values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
            values.put(MediaStore.Downloads.IS_PENDING, 1);
            uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (uri == null) return null;
            try (InputStream in = new BufferedInputStream(new FileInputStream(source));
                    OutputStream out = resolver.openOutputStream(uri)) {
                if (out == null) throw new IOException("Downloads stream unavailable");
                byte[] buffer = new byte[16384];
                int read;
                while ((read = in.read(buffer)) != -1) out.write(buffer, 0, read);
                out.flush();
            }
            ContentValues done = new ContentValues();
            done.put(MediaStore.Downloads.IS_PENDING, 0);
            resolver.update(uri, done, null, null);
            String actualName = fileName;
            try (Cursor cursor = resolver.query(
                    uri, new String[] {MediaStore.Downloads.DISPLAY_NAME}, null, null, null)) {
                if (cursor != null && cursor.moveToFirst()) {
                    String queried = cursor.getString(0);
                    if (queried != null && !queried.isEmpty()) actualName = queried;
                }
            } catch (Exception ignored) {
                // fall back to the requested filename
            }
            return Environment.DIRECTORY_DOWNLOADS + "/" + actualName;
        } catch (Exception e) {
            if (uri != null) {
                try {
                    resolver.delete(uri, null, null);
                } catch (Exception ignored) {
                    // nothing left to clean up
                }
            }
            return null;
        }
    }

    /** Commits the APK through Android's own PackageInstaller session. */
    private static void commitPackageInstallerSession(Context context, File apkFile) throws Exception {
        PackageManager pm = context.getPackageManager();
        PackageInstaller installer = pm.getPackageInstaller();
        if (installer == null) throw new IOException("Package installer unavailable");
        long size = apkFile.length();
        PackageInstaller.SessionParams params =
                new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setSize(size);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            try {
                params.setInstallReason(PackageManager.INSTALL_REASON_USER);
            } catch (Exception ignored) {
                // optional metadata
            }
        }
        int sessionId = installer.createSession(params);
        boolean committed = false;
        try {
            Intent resultIntent = new Intent(ACTION_INSTALL_RESULT);
            resultIntent.setPackage(context.getPackageName());
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                // The system fills in EXTRA_STATUS / EXTRA_INTENT on delivery.
                flags |= PendingIntent.FLAG_MUTABLE;
            }
            PendingIntent pending =
                    PendingIntent.getBroadcast(context, sessionId, resultIntent, flags);
            try (PackageInstaller.Session session = installer.openSession(sessionId)) {
                try (InputStream in = new BufferedInputStream(new FileInputStream(apkFile));
                        OutputStream out = session.openWrite("base.apk", 0, size)) {
                    byte[] buffer = new byte[65536];
                    int read;
                    while ((read = in.read(buffer)) != -1) out.write(buffer, 0, read);
                    out.flush();
                }
                session.commit(pending.getIntentSender());
                committed = true;
            }
        } finally {
            if (!committed) {
                try {
                    installer.abandonSession(sessionId);
                } catch (Exception ignored) {
                    // session is already gone
                }
            }
        }
    }

    @PluginMethod
    public void canInstall(PluginCall call) {
        JSObject result = new JSObject();
        result.put("granted", canInstallPackages(getContext()));
        call.resolve(result);
    }

    @PluginMethod
    public void getInstallInfo(PluginCall call) {
        JSObject result = new JSObject();
        result.put("vivo", isVivoFamilyDevice());
        result.put("channel", updateChannel(getContext()));
        call.resolve(result);
    }

    @PluginMethod
    public void openDownloads(PluginCall call) {
        final Activity activity = getActivity();
        if (activity == null) {
            call.reject("No activity available to open Downloads");
            return;
        }
        activity.runOnUiThread(() -> {
            try {
                Intent intent = new Intent(android.app.DownloadManager.ACTION_VIEW_DOWNLOADS);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                activity.startActivity(intent);
                call.resolve();
            } catch (Exception e) {
                call.reject("Could not open Downloads", e);
            }
        });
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
            String safeVersion = safeVersionName(version);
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

            if (isVivoFamilyDevice()) {
                installOnVivo(call, context, apkFile, version);
                return;
            }

            openLegacyInstaller(call, context, apkFile);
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

    /**
     * Original install path for non-vivo devices: hand the cached APK to the
     * system installer through FileProvider. Kept unchanged on purpose.
     */
    private void openLegacyInstaller(final PluginCall call, final Context context, final File readyFile) {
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
    }

    /**
     * vivo / iQOO install path: commit a PackageInstaller.Session directly to
     * Android instead of ACTION_VIEW, which vivo's V-Appstore installer hijacks.
     * If the session cannot be started, save the APK to public Downloads so the
     * user can open it from Files/Downloads, and only then fall back to the
     * legacy URI handoff.
     */
    private void installOnVivo(final PluginCall call, final Context context, final File apkFile, final String version) {
        final String cachePath = apkFile.getAbsolutePath();
        SharedPreferences prefs =
                context.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit()
                .putString(PREF_CACHE_PATH, cachePath)
                .putString(PREF_VERSION, version == null ? "latest" : version)
                .apply();

        Exception sessionError = null;
        try {
            commitPackageInstallerSession(context, apkFile);
        } catch (Exception e) {
            sessionError = e;
        }
        if (sessionError == null) {
            postToUi(() -> {
                JSObject result = new JSObject();
                result.put("status", "installer_opened");
                result.put("strategy", "package_installer");
                call.resolve(result);
            });
            return;
        }
        final String saved =
                ensureSavedToDownloads(context, cachePath, version == null ? "latest" : version);
        if (saved != null) {
            postToUi(() -> {
                //noinspection ResultOfMethodCallIgnored
                apkFile.delete();
                JSObject result = new JSObject();
                result.put("status", "saved_to_downloads");
                result.put("path", saved);
                call.resolve(result);
            });
            return;
        }
        // Last resort: original handoff (may open vivo's V-Appstore installer).
        openLegacyInstaller(call, context, apkFile);
    }
}
