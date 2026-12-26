# Login settings

Players log in with Google, through Auth0. `terraform/auth0.tf` manages the
Auth0 applications and API. The settings below are made by hand, so check them
here if login breaks or needs setting up again.

## Google

In the [Google Auth Platform](https://console.cloud.google.com/auth/overview):

- **Branding:** the app is called jeremyy.dev, with these links:
  - Home page: `https://jeremyy.dev`
  - Privacy policy: `https://jeremyy.dev/privacy/`
  - Terms of service: `https://jeremyy.dev/terms/`
- **Authorised domains:** `jeremyy.dev` and `auth0.com`.
- **Audience:** External, and In production. While it says Testing, only the
  listed test users can log in.
- **Client:** a web application with these redirect URIs:
  - `https://login.jeremyy.dev/login/callback`
  - `https://dev-wzadxrbi8nvn8iuk.us.auth0.com/login/callback`

The privacy and terms pages are in the jeremyyap.github.io repo. Keep the
privacy page true to what the site stores.

## Auth0

In the [Auth0 dashboard](https://manage.auth0.com/):

- **Branding > Custom Domains:** `login.jeremyy.dev`, with Auth0-managed
  certificates. Its CNAME record is in the jeremyyap.github.io repo
  (`terraform/dns.tf`) and must stay DNS-only in Cloudflare.
- **Authentication > Social > Google:** the client ID and secret from the
  Google client above. Auth0's shared developer keys don't work with a custom
  domain. Never put the secret in this repo or in Terraform.
- **Applications > Xword SG > Connections:** Google on, Facebook off. The same
  for **Cryptic SG**.
- **Settings > General > Friendly Name:** jeremyy.dev. The login page shows it
  in "Log in to jeremyy.dev to continue to Xword SG."
