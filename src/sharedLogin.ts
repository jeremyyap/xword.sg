// Logging in on one jeremyy.dev site logs the player in to the others. They
// share a login at login.jeremyy.dev, but Auth0's library only checks it on a
// site where its own "is authenticated" cookie is set. So keep those cookies on
// jeremyy.dev, where every site can see them. They hold no token.
// Keep in step with src/sharedLogin.ts in jeremyyap/cryptic-sg.
export const LOGIN_COOKIE_DOMAIN = window.location.hostname.endsWith(
  ".jeremyy.dev",
)
  ? "jeremyy.dev"
  : undefined;

// Call before the first render. If the player has logged in on another site,
// the library then checks the shared login as it starts. If that login has
// ended, it removes this site's cookie again.
export function joinSharedLogin(clientId: string) {
  if (
    LOGIN_COOKIE_DOMAIN &&
    /(^|; )auth0\.\w+\.is\.authenticated=true/.test(document.cookie)
  ) {
    document.cookie = `auth0.${clientId}.is.authenticated=true; domain=${LOGIN_COOKIE_DOMAIN}; path=/; secure; samesite=none`;
  }
}
