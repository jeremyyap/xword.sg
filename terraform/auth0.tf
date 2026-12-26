provider "auth0" {}

locals {
  auth0_tenant_domain = "dev-wzadxrbi8nvn8iuk.us.auth0.com"
  # Tokens name the domain the player logged in through. Pages opened before
  # the move to login.jeremyy.dev still use the tenant's own domain.
  auth0_issuers = [
    "https://login.jeremyy.dev/",
    "https://${local.auth0_tenant_domain}/",
  ]
}

resource "auth0_client" "xword_sg" {
  name                 = "Xword SG"
  app_type             = "spa"
  custom_login_page_on = true
  # Only needed for embedded login (a password form on our own page).
  # The app uses Universal Login via loginWithRedirect, so keep it off.
  cross_origin_auth = false
  # Cryptic SG (jeremyyap/cryptic-sg) still logs in through this application.
  callbacks           = ["http://localhost:5173", local.site_url, "http://localhost:5173/builder/", "${local.site_url}/builder/", "http://localhost:5174/editor/", "https://cryptic.jeremyy.dev/editor/"]
  allowed_origins     = ["http://localhost:5173", local.site_url, "http://localhost:5174", "https://cryptic.jeremyy.dev"]
  allowed_logout_urls = ["http://localhost:5173", local.site_url, "http://localhost:5173/builder/", "${local.site_url}/builder/", "http://localhost:5174/editor/", "https://cryptic.jeremyy.dev/editor/"]
  web_origins         = ["http://localhost:5173", local.site_url, "http://localhost:5174", "https://cryptic.jeremyy.dev"]
}

resource "auth0_resource_server" "api_xword_sg" {
  name       = local.api_domain
  identifier = "https://${local.api_domain}"
}