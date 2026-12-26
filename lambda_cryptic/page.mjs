// A clue's own page, /yyyy-MM-dd, and its picture, /yyyy-MM-dd.png. The page
// is the site's index.html with the clue in its preview tags: chat apps read
// those without running the player, so they must be there from the start.

import { clueWords, enumeration } from "./clue.mjs";
import { drawPicture } from "./picture.mjs";
import { key } from "./schedule.mjs";
import { labelColour, tilePath } from "./tiles.mjs";

const PATH = /^\/(\d{4}-\d{2}-\d{2})(\.png)?$/;

const escape = (text) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll('"', "&quot;");

const formatDate = (date) =>
  new Date(date).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

function previewTags(clue, siteUrl) {
  const text = `${clueWords(clue.clue).join(" ")} (${enumeration(clue.answer)})`;
  const tags = {
    "og:site_name": "Cryptic SG",
    "og:title": text,
    "og:description": `Cryptic SG, ${formatDate(clue.date)}`,
    "og:image": `${siteUrl}/${clue.date}.png`,
    "og:image:type": "image/png",
    "og:image:width": "1200",
    "og:image:height": "630",
    "og:image:alt": text,
  };
  return [
    ...Object.entries(tags).map(
      ([name, value]) =>
        `<meta property="${name}" content="${escape(value)}" />`,
    ),
    '<meta name="twitter:card" content="summary_large_image" />',
  ].join("\n");
}

/**
 * @param {object} deps
 * @param {import("./store.mjs").Store} deps.store
 * @param {string} deps.siteUrl
 */
export function createPageHandler({ store, siteUrl }) {
  const reply = (statusCode, type, body, maxAge, isBase64Encoded = false) => ({
    statusCode,
    headers: {
      "content-type": type,
      "cache-control": `public, max-age=${maxAge}`,
    },
    body,
    isBase64Encoded,
  });

  return async function handler(event) {
    const [, date, png] = PATH.exec(event.rawPath) ?? [];
    // Only published clues are in the site bucket.
    const json = date && (await store.get("site", key(date)));
    const clue = json && JSON.parse(json);

    if (png) {
      if (!clue) return reply(404, "text/plain", "Not found", 60);
      const picture = await drawPicture(
        clue,
        await store.get("site", tilePath(date)),
        labelColour(date),
      );
      const body = Buffer.from(picture).toString("base64");
      return reply(200, "image/png", body, 3600, true);
    }

    // With no such clue, the player shows the latest one.
    let html = await store.get("site", "index.html");
    if (clue) {
      html = html
        .replace(/<meta\s+property="og:(title|description)"[^>]*>\s*/g, "")
        .replace("</head>", () => `${previewTags(clue, siteUrl)}\n</head>`);
    }
    return reply(200, "text/html; charset=utf-8", html, 60);
  };
}
