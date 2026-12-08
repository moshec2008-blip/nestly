/**
 * Google sign-in does not work inside the embedded browsers of other apps
 * (Google refuses them, or the link is handed to Gmail/Google instead of
 * finishing the sign-in). Detect those so we can ask to open a real browser.
 */
export const IN_APP_BROWSER_EVENT = "nestly:in-app-browser";

export function isInAppBrowser(userAgent: string): boolean {
  return (
    /; wv\)/.test(userAgent) || // Android WebView
    /\b(FBAN|FBAV|FB_IAB|Instagram|Line\/|MicroMessenger|Snapchat|TikTok|musical_ly|Twitter|LinkedInApp|Pinterest|GSA\/|GoogleApp)/i.test(userAgent) ||
    (/iPhone|iPad|iPod/.test(userAgent) && !/Safari|CriOS|FxiOS|EdgiOS/.test(userAgent)) // iOS WebView
  );
}

/** Android: a link that opens this page in Chrome itself. */
export function chromeIntentUrl(href: string): string {
  const url = new URL(href);
  return `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=${url.protocol.replace(":", "")};package=com.android.chrome;end`;
}
