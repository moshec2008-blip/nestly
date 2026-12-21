/**
 * Lock the app on this device behind the phone's own identity check (Face ID, fingerprint or the device
 * passcode), through a passkey of the device. This is a lock on the screen, kept on this device only:
 * it keeps someone who picks up the phone from reading the family's money. It is not encryption.
 */
const CRED_KEY = "nestly-applock-cred";
const OPEN_KEY = "nestly-applock-open";
/** Locks again after the app was away this long. */
export const RELOCK_AFTER_MS = 60_000;

const toB64 = (buffer: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64 = (value: string) => Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

export function isLockOn(): boolean {
  try {
    return Boolean(window.localStorage.getItem(CRED_KEY));
  } catch {
    return false;
  }
}

/** True when the app should ask now: the lock is on and this session has not been opened. */
export function isLocked(): boolean {
  try {
    return isLockOn() && window.sessionStorage.getItem(OPEN_KEY) !== "1";
  } catch {
    return false;
  }
}

export function markOpen(open: boolean) {
  try {
    if (open) window.sessionStorage.setItem(OPEN_KEY, "1");
    else window.sessionStorage.removeItem(OPEN_KEY);
    document.documentElement.toggleAttribute("data-applock", !open && isLockOn());
  } catch {
    // no storage: nothing to lock with
  }
}

export function shouldRelock(hiddenAt: number | null, now: number): boolean {
  return hiddenAt !== null && now - hiddenAt >= RELOCK_AFTER_MS;
}

export async function isLockSupported(): Promise<boolean> {
  try {
    return Boolean(window.PublicKeyCredential) && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch {
    return false;
  }
}

const challenge = () => crypto.getRandomValues(new Uint8Array(32));

/** Registers a passkey on this device (asks Face ID once). Resolves true when the lock is on. */
export async function enableLock(): Promise<boolean> {
  try {
    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge: challenge(),
        rp: { name: "Nestly", id: window.location.hostname },
        user: { id: crypto.getRandomValues(new Uint8Array(16)), name: "nestly-device", displayName: "Nestly" },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 },
        ],
        authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "preferred" },
        timeout: 60_000,
      },
    })) as PublicKeyCredential | null;
    if (!credential) return false;
    window.localStorage.setItem(CRED_KEY, toB64(credential.rawId));
    markOpen(true); // just verified
    return true;
  } catch {
    return false;
  }
}

/** Asks for Face ID (or the device passcode). Opens the app for this session on success. */
export async function unlock(): Promise<boolean> {
  try {
    const id = window.localStorage.getItem(CRED_KEY);
    if (!id) return true;
    const result = await navigator.credentials.get({
      publicKey: { challenge: challenge(), rpId: window.location.hostname, allowCredentials: [{ type: "public-key", id: fromB64(id) }], userVerification: "required", timeout: 60_000 },
    });
    if (!result) return false;
    markOpen(true);
    return true;
  } catch {
    return false;
  }
}

export function disableLock() {
  try {
    window.localStorage.removeItem(CRED_KEY);
    window.sessionStorage.removeItem(OPEN_KEY);
    document.documentElement.removeAttribute("data-applock");
  } catch {
    // ignore
  }
}

/** Runs before the page paints, so a locked app never flashes its content. */
export const LOCK_BOOT_SCRIPT = `try{if(localStorage.getItem(${JSON.stringify(CRED_KEY)})&&sessionStorage.getItem(${JSON.stringify(OPEN_KEY)})!=="1")document.documentElement.setAttribute("data-applock","")}catch(e){}`;
