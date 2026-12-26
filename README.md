# Xword SG

Daily crosswords with a local twist, at https://xword.jeremyy.dev.

A React app that shows one puzzle per day, published at 8am Singapore
time, and times the solve. Progress is kept in the browser and, for
logged-in players, synced to the server every 30 seconds so it follows
them across devices.

To build your own crossword grids with this code, with or without an AI
assistant, see [docs/grids.md](docs/grids.md).

The code is MIT-licensed (see [LICENSE](LICENSE)). Puzzles and the private
word list aren't part of the repo. `public/wordlists/spreadthewordlist.dict`
is [Spread the Wordlist](https://www.spreadthewordlist.com) by Brooke Husic
and Enrique Henestroza Anguiano, under CC BY-NC-SA 4.0, not the MIT licence.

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
- **Publish Lambda** (`lambda_publish_crossword/`) runs daily at 8am SGT.
  It copies that day's puzzle from the queue bucket into the site,
  refreshes `latest.json` and posts to Telegram.
- **Auth0** handles login; its application settings are in
  `terraform/auth0.tf`. Players log in at login.jeremyy.dev, a custom domain.
  The settings made by hand are in [docs/login.md](docs/login.md).

DNS for xword.jeremyy.dev is in Cloudflare, managed from the
jeremyyap.github.io repo.

## Deploying

Pushing to `main` deploys through GitHub Actions
(`.github/workflows/deploy.yml`):

1. The **plan** job lints and builds the site, then runs `terraform plan`
   and shows the plan in the run's summary. Pull requests stop here.
2. The **deploy** job waits for approval of the `production` environment,
   re-plans, checks the plan still matches the reviewed one, applies it and
   refreshes CloudFront. It is skipped when there is nothing to change.

The workflow signs in to AWS with GitHub's OIDC tokens and the roles in
`terraform/github.tf`, so no AWS keys are stored in GitHub. It needs these
repository settings:

- Variables `AWS_PLAN_ROLE_ARN` and `AWS_DEPLOY_ROLE_ARN`, from
  `terraform output`.
- Secrets `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `ALERT_EMAIL`,
  `AUTH0_DOMAIN`, `AUTH0_CLIENT_ID` and `AUTH0_CLIENT_SECRET`.
- Optional secret `BUILDER_ADMINS`: who may use the builder (see below).

To check a plan on your own machine, build first, since Terraform compares
the live site with your local build. Don't apply from there: an old build
would replace the live site.

```bash
npm run build
. ./.env && terraform -chdir=terraform plan
```

`.env` holds the Terraform variables that stay out of
this repo: `TF_VAR_TELEGRAM_BOT_TOKEN`, `TF_VAR_TELEGRAM_CHAT_ID` and
`TF_VAR_ALERT_EMAIL` (for the $1 monthly budget alert), and optionally
`TF_VAR_BUILDER_ADMINS`. The Auth0 provider
reads `AUTH0_DOMAIN`, `AUTH0_CLIENT_ID` and `AUTH0_CLIENT_SECRET` from the
environment.

## Builder

`/builder/` is a puzzle editor (`builder/index.html`, `src/builder/`),
built as its own page, so none of its code loads for players. It builds grids
up to 15x15.

Anyone can use it without logging in. Public visitors get editing, fill
help, checks, Preview and Export, with drafts and their word list kept in
their own browser. Their word list starts as Spread the Wordlist
(`public/wordlists/spreadthewordlist.dict`, CC BY-NC-SA 4.0, credited in
the builder), and they can load their own. Logging in as an editor adds
the schedule, saving and publishing, past clues and the private shared word
list; those are marked _(editors)_ below, and the API refuses them to
anyone else.

- **Editing:** black squares (mirrored through the centre by default),
  letters, circled squares and clues, with undo. An optional "Did you know?"
  line, shown after solving, is saved as ipuz's `explanation`, in plain text.
- **Schedule** _(editors)_: a calendar of published, queued and empty days. Open any
  of them, or start a puzzle for an empty one.
- **Save** _(editors)_: queue the puzzle for its date, move it to another date, take
  it out of the queue, or update a published puzzle in place. Before
  saving, it says what changes, and warns when an edit to a live puzzle
  could upset players' progress. Saves overwrite; there's no history.
- **Opening and exporting** ipuz files, and **Preview**: play the draft in
  the real player, without saving progress.
- **Checks:** what's left before the puzzle can be published. The API
  checks again before saving.
- **Fill** (the tab beside the clues):
  - suggestions for the selected answer from your word list: 30 at a
    time, best first and shuffled within each score, with dead ends (words
    that leave no way to fill the rest of the grid) struck out;
  - answers used in the last 3 months ranked lower in suggestions, autofill
    and browsing, more if used in the last month or often _(editors)_;
  - autofill for the empty squares, keeping your letters, or browse fills
    one at a time, previewed in the grid, and use the one you like. When
    few squares are left it lists every possible fill, best first;
    otherwise it shows samples, each avoiding the last ones' words;
  - each answer's score, to change, and its past clues, to reuse
    _(editors)_;
  - the grid's answers that aren't in the list.
- **Word list:** search it (`K?A?U` for patterns), rescore, add and remove
  words, then save. Also download it, and restore an earlier version
  _(editors)_ or load your own list _(public)_.

Drafts are kept in the browser until saved. A CloudFront function
(`terraform/functions/pages.js`) serves `/builder/` from its
`index.html`.

Anyone can use the builder without logging in. Its API (`lambda_builder/`,
at `/api/builder/*`), for everything marked _(editors)_, only lets in the
Auth0 accounts listed in
`BUILDER_ADMINS`, comma-separated. To add one, log in to the builder: it
shows the account's ID. Add it to the secret (and `.env`), then deploy.

The word list is private. It lives in the queue bucket as
`wordlist/current.dict` (gzipped, one `WORD;score` per line) and never in
this repo; the builder downloads it through a short-lived signed link.
Scores run 0 to 100: 50 and up are clean, 40s are fine, lower ones aren't
suggested, and 0 means never. The queue bucket is versioned: each save keeps
the version it replaced, the last 30 are kept, and Word list > Earlier
versions restores any of them (old copies of queued puzzles are kept for 30
days).

From your own machine, with your AWS credentials, `lambda_builder/cli.mjs`
pulls the list to `~/wordlists/xwordsg.dict` and past answers and clues to
`~/wordlists/past-clues.json` (where `scripts/grid.ts` reads them, to rank
past answers lower), and pushes a file of changes, one `WORD;score` or `WORD;remove` per
line with an optional `# reason`. Push shows what would change and saves
only with `--yes`; like the builder, it changes only the words named and
won't overwrite a save made in between.

```sh
node lambda_builder/cli.mjs pull
node lambda_builder/cli.mjs push changes.txt          # preview
node lambda_builder/cli.mjs push changes.txt --yes    # save
```

`scripts/grid.ts` runs the same fill solver in a terminal, against the local
copy of the list (`~/wordlists/xwordsg.dict`, or `--words`): check a grid,
count pattern matches, list or sample fills, and save a grid for the
builder's Open. Grids are rows joined by `/`, with `.` for empty and `#` for
blocks:

```sh
node scripts/grid.ts fill "#..../...../LAKSA/...../....#" --clean
node scripts/grid.ts save "#COAT/ERASE/LAKSA/KNEEL/SENT#" laksa.json
```

`node scripts/grid.ts --help` lists the commands, and
[docs/grids.md](docs/grids.md) is a guide for anyone (with any word list).

`npm test --prefix lambda_builder` tests the API. In development,
`localStorage["xwordsg:builder:dev-token"]` stands in for a login; production
builds leave that out.

## Publishing puzzles

Upload each puzzle, in [ipuz](https://www.ipuz.org) format, to the queue
bucket as `crosswords/YYYY-MM-DD.json`. It goes live at 8am on that date.

## Cryptic SG

A cryptic clue a day, at https://cryptic.jeremyy.dev, with three hints: the
definition, the indicators, and one letter that the player picks. In a double
or triple definition, the indicators hint marks the other definitions. Progress is
kept in the browser. The pages are in `cryptic/`, the code in `src/cryptic/`
and the hosting in `terraform/cryptic.tf`.

```bash
npm run dev:cryptic
```

Clues are read from `public-cryptic/cryptics/`, which is not in git: add
`YYYY-MM-DD.json`, `latest.json` and `index.json` files there to play locally.
`lambda_cryptic/clue.d.mts` describes a clue, and `index.json` is
`{ "dates": ["YYYY-MM-DD"] }`.

**Queueing clues:** `/editor/` writes, previews and schedules them, for the
accounts in `BUILDER_ADMINS`. Its API is in `lambda_cryptic/`. Clues wait in
the queue bucket as `cryptics/YYYY-MM-DD.json`, where removed and overwritten
ones are kept for 30 days.

**Publishing:** a second function in `lambda_cryptic/` runs at 8am Singapore
time. It publishes every queued clue that's due, so it catches up on a day it
missed. On a day with no clue, the last one stays up. It posts to Telegram only
if the secret `CRYPTIC_TELEGRAM_CHAT_ID` is set
(`TF_VAR_CRYPTIC_TELEGRAM_CHAT_ID` in `.env`).

**Shared links:** each clue has its own page, `/YYYY-MM-DD`, so that chat apps
can show the clue on that day's tiles. A third function in `lambda_cryptic/`
adds the preview tags to `index.html` and draws the picture,
`/YYYY-MM-DD.png`.

**Setting up the domain** takes two deploys: see the top of
`terraform/cryptic.tf`.

`npm test --prefix lambda_cryptic` tests the API, the publisher and the
shared pages.
