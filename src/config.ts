// Keep in step with var.domain in terraform/main.tf.
export const SITE_URL = "https://xword.jeremyy.dev";
// Same origin: CloudFront sends /api/* to the saves Lambda (terraform/saves.tf).
// In development, Vite proxies /api to the live site (vite.config.ts).
export const API_URL = "/api";
// The Auth0 API identifier (auth0_resource_server in terraform/auth0.tf).
export const AUTH0_AUDIENCE = "https://api.xword.jeremyy.dev";
