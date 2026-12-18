package `in`.rbu.eiadmin

import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import android.util.Log
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Native Google sign-in through Android Credential Manager. Shows the system
 * account chooser sheet and returns a Google ID token; the web layer verifies
 * it with Supabase (`signInWithIdToken`) exactly like the web GIS credential.
 * The hashed nonce goes to Google here; the raw nonce stays in JavaScript and
 * is sent to Supabase with the token.
 *
 * Rejections: "cancelled" when the user dismisses the sheet, anything else
 * when Credential Manager is unavailable so the caller can fall back to the
 * Custom Tab OAuth flow.
 */
@CapacitorPlugin(name = "GoogleCredential")
class GoogleCredentialPlugin : Plugin() {

    companion object {
        private const val TAG = "GoogleCredential"
    }

    private val scope = CoroutineScope(Dispatchers.Main + SupervisorJob())
    private val inFlight = AtomicBoolean(false)

    override fun handleOnDestroy() {
        scope.cancel()
        super.handleOnDestroy()
    }

    @PluginMethod
    fun signIn(call: PluginCall) {
        Log.d(TAG, "signIn called")
        val serverClientId = call.getString("serverClientId")
        val nonceHash = call.getString("nonceHash")
        if (serverClientId.isNullOrEmpty() || nonceHash.isNullOrEmpty()) {
            call.reject("credential_error: missing sign-in parameters")
            return
        }
        val hostActivity = activity
        if (hostActivity == null) {
            call.reject("credential_error: no activity")
            return
        }
        if (!inFlight.compareAndSet(false, true)) {
            call.reject("credential_error: sign-in already in progress")
            return
        }

        val option = GetGoogleIdOption.Builder()
            .setFilterByAuthorizedAccounts(false)
            .setServerClientId(serverClientId)
            .setNonce(nonceHash)
            .setAutoSelectEnabled(false)
            .build()
        val request = GetCredentialRequest.Builder()
            .addCredentialOption(option)
            .build()
        val manager = CredentialManager.create(hostActivity)

        scope.launch {
            try {
                val result = manager.getCredential(hostActivity, request)
                val credential = result.credential
                if (
                    credential is CustomCredential &&
                    credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
                ) {
                    val googleCredential = GoogleIdTokenCredential.createFrom(credential.data)
                    val ret = JSObject()
                    ret.put("token", googleCredential.idToken)
                    call.resolve(ret)
                } else {
                    call.reject("credential_error: unexpected credential type")
                }
            } catch (e: GetCredentialCancellationException) {
                Log.d(TAG, "sign-in cancelled by user", e)
                call.reject("cancelled", e)
            } catch (e: GetCredentialException) {
                Log.w(TAG, "getCredential failed: ${e.javaClass.simpleName}: ${e.message}", e)
                call.reject("credential_error", e)
            } catch (e: Exception) {
                Log.w(TAG, "signIn failed: ${e.javaClass.simpleName}: ${e.message}", e)
                call.reject("credential_error", e)
            } finally {
                inFlight.set(false)
            }
        }
    }
}
