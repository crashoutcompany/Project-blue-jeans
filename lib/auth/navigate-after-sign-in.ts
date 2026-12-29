/**
 * Full-page navigation after a sign-in that happened in the browser (email
 * OTP). A soft `router.replace` + `router.refresh()` could reuse the
 * signed-out RSC payload the client router already held for the target
 * (e.g. `/` prefetched from the sign-in page), so `/` kept showing the
 * landing page until a reload. A document load sends the new session cookie
 * and renders the signed-in view. `replace` keeps /signin out of history.
 */
export function navigateAfterSignIn(url: string) {
  window.location.replace(url);
}
