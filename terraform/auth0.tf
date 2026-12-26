provider "auth0" {}

resource "auth0_client" "xword_sg" {
  name                 = "Xword SG"
  app_type             = "spa"
  custom_login_page_on = true
  # Only needed for embedded login (a password form on our own page).
  # The app uses Universal Login via loginWithRedirect, so keep it off.
  cross_origin_auth   = false
  callbacks           = ["http://localhost:5173", local.site_url, "http://localhost:5173/builder/", "${local.site_url}/builder/", "http://localhost:5174/editor/", "${local.cryptic_url}/editor/"]
  allowed_origins     = ["http://localhost:5173", local.site_url, "http://localhost:5174", local.cryptic_url]
  allowed_logout_urls = ["http://localhost:5173", local.site_url, "http://localhost:5173/builder/", "${local.site_url}/builder/", "http://localhost:5174/editor/", "${local.cryptic_url}/editor/"]
  web_origins         = ["http://localhost:5173", local.site_url, "http://localhost:5174", local.cryptic_url]
}

resource "auth0_resource_server" "api_xword_sg" {
  name       = local.api_domain
  identifier = "https://${local.api_domain}"
}