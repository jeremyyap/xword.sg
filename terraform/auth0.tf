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
  # The cryptic.jeremyy.dev and localhost:5174 addresses can go once Cryptic SG
  # logs in through its own application, below.
  callbacks           = ["http://localhost:5173", local.site_url, "http://localhost:5173/builder/", "${local.site_url}/builder/", "http://localhost:5174/editor/", "https://cryptic.jeremyy.dev/editor/"]
  allowed_origins     = ["http://localhost:5173", local.site_url, "http://localhost:5174", "https://cryptic.jeremyy.dev"]
  allowed_logout_urls = ["http://localhost:5173", local.site_url, "http://localhost:5173/builder/", "${local.site_url}/builder/", "http://localhost:5174/editor/", "https://cryptic.jeremyy.dev/editor/"]
  web_origins         = ["http://localhost:5173", local.site_url, "http://localhost:5174", "https://cryptic.jeremyy.dev"]
}

# Cryptic SG's application (jeremyyap/cryptic-sg), so that its login page shows
# its own name. It's here because this repo has the Auth0 credentials. Google is
# switched on for it by hand (docs/login.md).
resource "auth0_client" "cryptic_sg" {
  name                = "Cryptic SG"
  app_type            = "spa"
  oidc_conformant     = true
  cross_origin_auth   = false
  grant_types         = ["authorization_code", "refresh_token"]
  callbacks           = ["https://cryptic.jeremyy.dev/editor/", "http://localhost:5174/editor/"]
  allowed_origins     = ["https://cryptic.jeremyy.dev", "http://localhost:5174"]
  allowed_logout_urls = ["https://cryptic.jeremyy.dev/editor/", "http://localhost:5174/editor/"]
  web_origins         = ["https://cryptic.jeremyy.dev", "http://localhost:5174"]

  # The login library only accepts RS256, and Auth0's default is HS256.
  jwt_configuration {
    alg = "RS256"
  }
}

# Not a secret. It goes in cryptic-sg's src/config.ts.
output "cryptic_client_id" {
  description = "Client ID of Cryptic SG's Auth0 application"
  value       = auth0_client.cryptic_sg.client_id
}

resource "auth0_resource_server" "api_xword_sg" {
  name       = local.api_domain
  identifier = "https://${local.api_domain}"
}
