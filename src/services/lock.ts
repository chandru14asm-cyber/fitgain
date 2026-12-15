import * as LocalAuthentication from "expo-local-authentication";

/**
 * Optional app lock with Face ID / Touch ID / Android biometrics, falling back
 * to the device passcode. This only gates the UI: it does not encrypt the
 * database (see README → Security).
 */
export async function lockAvailability() {
  const hasHardware = await LocalAuthentication.hasHardwareAsync();
  const enrolled = await LocalAuthentication.isEnrolledAsync();
  const level = await LocalAuthentication.getEnrolledLevelAsync();
  const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
  const faceId = types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION);
  return { hasHardware, enrolled, canUsePasscode: level !== LocalAuthentication.SecurityLevel.NONE, faceId };
}

export async function authenticate(reason = "Unlock FitGain"): Promise<{ ok: boolean; error?: string }> {
  const r = await LocalAuthentication.authenticateAsync({ promptMessage: reason, fallbackLabel: "Use passcode", disableDeviceFallback: false, cancelLabel: "Cancel" });
  return r.success ? { ok: true } : { ok: false, error: r.error };
}
