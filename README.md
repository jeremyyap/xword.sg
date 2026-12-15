# xword

Daily crosswords with a local twist, at https://xword.jeremyy.dev.

A React app that shows one puzzle per day, published at 10am Singapore
time. Progress is kept in the browser and, for logged-in players, synced
to the server every 30 seconds so it follows them across devices.

## Development

Needs Node 20.19+ (the saves Lambda runs on Node 26).

```bash
npm install
npm run dev
```

The dev server proxies `/api` to the live site, so logging in and saving
work against production. Puzzles are read from `public/crosswords/`, which
is not in git: copy a few `YYYY-MM-DD.json` files and a `latest.json`
there to play locally.

Other scripts: `npm run build`, `npm run lint`, `npm run format`.

## How it's hosted

Everything is in `terraform/`, on AWS in ap-southeast-1:

- **CloudFront** serves the site from a private S3 bucket and sends
  `/api/*` to the saves Lambda.
- **Saves Lambda** (`lambda_saves/`) checks the Auth0 token and reads or
  writes the player's progress in **DynamoDB**.
- **Publish Lambda** (`lambda_publish_crossword/`) runs daily at 10am SGT.
  It copies that day's puzzle from the queue bucket into the site,
  refreshes `latest.json` and posts to Telegram.
- **Auth0** handles login; its application settings are in
  `terraform/auth0.tf`.

DNS for xword.jeremyy.dev is in Cloudflare, managed from the
jeremyyap.github.io repo.

## Deploying

Terraform uploads the built site from `dist/`, so build first:

```bash
npm run build
make plan
make apply
```

`make` loads `.env`, which holds the Terraform variables that stay out of
this repo: `TF_VAR_TELEGRAM_BOT_TOKEN`, `TF_VAR_TELEGRAM_CHAT_ID` and
`TF_VAR_ALERT_EMAIL` (for the $1 monthly budget alert).

## Publishing puzzles

Upload each puzzle, in [ipuz](https://www.ipuz.org) format, to the queue
bucket as `crosswords/YYYY-MM-DD.json`. It goes live at 10am on that date.
