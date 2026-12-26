// The three Lambda entry points, wired to S3, Auth0 and Telegram:
//   index.handler  the editor API (app.mjs)
//   index.publish  the daily publisher (publish.mjs)
//   index.page     each clue's page and picture, for shared links (page.mjs)
//
// The Auth0 access token comes in X-Auth-Token, because CloudFront uses
// Authorization to sign its request to the function URL.

import { createRemoteJWKSet, jwtVerify } from "jose";
import { S3Client } from "@aws-sdk/client-s3";
import { createHandler } from "./app.mjs";
import { createPageHandler } from "./page.mjs";
import { createPublisher } from "./publish.mjs";
import { createS3Store } from "./store.mjs";

const {
  QUEUE_BUCKET,
  SITE_BUCKET,
  SITE_URL,
  AUDIENCE,
  TOKEN_ISSUER = "",
  JWKS_URI,
  ADMINS = "",
  TELEGRAM_BOT_TOKEN,
  TELEGRAM_CHAT_ID,
} = process.env;

const list = (text) =>
  text
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

const store = createS3Store(new S3Client({}), {
  queue: QUEUE_BUCKET,
  site: SITE_BUCKET,
});

// Only the API has these settings; the publisher runs without them.
const jwks = JWKS_URI && createRemoteJWKSet(new URL(JWKS_URI));

async function verify(token) {
  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer: list(TOKEN_ISSUER),
      audience: AUDIENCE,
      algorithms: ["RS256"],
    });
    return typeof payload.sub === "string" ? payload.sub : null;
  } catch (err) {
    console.log("token rejected:", err.code ?? err.message);
    return null;
  }
}

// Posts to Telegram, if a chat is set. The clue is already live by now, so a
// failure is only logged.
async function announce(date) {
  if (!TELEGRAM_CHAT_ID) return;
  try {
    const response = await fetch(
      `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chat_id: TELEGRAM_CHAT_ID,
          text: `New Cryptic SG clue: ${SITE_URL}/${date}`,
        }),
      },
    );
    if (!response.ok) console.error("telegram refused:", response.status);
  } catch (err) {
    // Not err.message, which could hold the URL and so the token.
    console.error("telegram failed:", err.name);
  }
}

export const handler = createHandler({ store, verify, admins: list(ADMINS) });
export const publish = createPublisher({ store, announce });
export const page = createPageHandler({ store, siteUrl: SITE_URL });
