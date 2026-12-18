import { registerPlugin } from "@capacitor/core";
import { GOOGLE_GIS_CLIENT_ID } from "../../config";
import { createGoogleNonce } from "./gis";

interface GoogleCredentialPlugin {
  signIn(options: {
    serverClientId: string;
    nonceHash: string;
  }): Promise<{ token: string }>;
}

const GoogleCredential =
  registerPlugin<GoogleCredentialPlugin>("GoogleCredential");

export type NativeGoogleOutcome =
  | { status: "credential"; token: string; nonce: string }
  | { status: "cancelled" }
  | { status: "unavailable" };

/**
 * Native Android sign-in through Credential Manager: the system bottom-sheet
 * account chooser returns a Google ID token, verified by Supabase exactly like
 * the web GIS credential. Returns "unavailable" for any failure so callers can
 * fall back to the Custom Tab OAuth flow; only an explicit user cancellation
 * is reported separately so no second flow is forced on the user.
 */
export async function getNativeGoogleCredential(): Promise<NativeGoogleOutcome> {
  let nonceData: { nonce: string; hashedNonce: string };
  try {
    nonceData = await createGoogleNonce();
  } catch (err) {
    console.warn("[GoogleCredential] nonce creation failed", err);
    return { status: "unavailable" };
  }
  try {
    const { token } = await GoogleCredential.signIn({
      serverClientId: GOOGLE_GIS_CLIENT_ID,
      nonceHash: nonceData.hashedNonce,
    });
    if (!token) return { status: "unavailable" };
    return { status: "credential", token, nonce: nonceData.nonce };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err ?? "");
    console.warn("[GoogleCredential] signIn failed:", message);
    if (/cancel/i.test(message)) return { status: "cancelled" };
    return { status: "unavailable" };
  }
}
