// Keep in step with var.domain in terraform/main.tf.
export const SITE_URL = "https://xword.jeremyy.dev";
// Same origin: CloudFront sends /api/* to the saves Lambda (terraform/saves.tf).
// In development, Vite proxies /api to the live site (vite.config.ts).
export const API_URL = "/api";
// Auth0's custom domain for this tenant. The APIs accept its tokens
// (auth0_issuers in terraform/auth0.tf).
export const AUTH0_DOMAIN = "login.jeremyy.dev";
// Xword SG's Auth0 application (terraform/auth0.tf).
export const AUTH0_CLIENT_ID = "Dk9lHROKspMALCwC2yQuXq6ghQLoJxyQ";
// The Auth0 API identifier (auth0_resource_server in terraform/auth0.tf).
export const AUTH0_AUDIENCE = "https://api.xword.jeremyy.dev";
