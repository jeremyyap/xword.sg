// The picture that chat apps show for a clue's link: the clue on a sign, on a
// wall of the day's tiles.

import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import { clueWords, enumeration } from "./clue.mjs";

const WIDTH = 1200;
const HEIGHT = 630;
const TILE = 150;

const SIGN = { width: 960, border: 10, top: 84, bottom: 56, side: 56 };
const LABEL = { width: 442, height: 110, overlap: 58, size: 60 };
const LINE_HEIGHT = 1.22;
// The clue is as big as it can be within these.
const MAX_SIZE = 88;
const TWO_LINE_SIZE = 74;
const MIN_SIZE = 24;
const MAX_TEXT_HEIGHT = 330;
// The answer's length, next to the clue's size.
const SMALL = 0.72;

// The colours are from src/cryptic/cryptic.css.
const LABELS = {
  red: { fill: "#d7261e", text: "#fbfaf6" },
  blue: { fill: "#1f4e9c", text: "#fbfaf6" },
  yellow: { fill: "#f6c90e", text: "#111111" },
};
const WHITE = "#fbfaf6";
const CANVAS = "#ece8df";
const INK = "#111111";
const QUIET = "#6b665e";

const read = (specifier) =>
  readFile(fileURLToPath(import.meta.resolve(specifier)));

let loading;
const load = () =>
  (loading ??= (async () => {
    const [wasm, ...fonts] = await Promise.all([
      read("@resvg/resvg-wasm/index_bg.wasm"),
      // Latin has nearly everything; the others have rarer letters.
      ...["latin", "latin-ext", "extra"].map((set) =>
        read(`@fontsource/caprasimo/files/caprasimo-${set}-400-normal.woff2`),
      ),
    ]);
    await initWasm(wasm);
    return fonts;
  })());

const escape = (text) =>
  text.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
  );

const document = (body, defs = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">${defs}<g font-family="Caprasimo">${body}</g></svg>`;

// Splits words into the fewest lines that fit, as even as possible. Returns
// null if a word is too wide.
export function breakLines(widths, space, max) {
  const fill = (limit) => {
    const lines = [];
    let width = Infinity;
    for (const [i, w] of widths.entries()) {
      if (w > limit) return null;
      if (width + space + w > limit) {
        lines.push([]);
        width = w;
      } else {
        width += space + w;
      }
      lines.at(-1).push(i);
    }
    return lines;
  };
  let best = fill(max);
  if (!best) return null;
  // Narrow the lines for as long as that doesn't add one.
  for (let limit = max - 10; limit > 0; limit -= 10) {
    const lines = fill(limit);
    if (!lines || lines.length > best.length) break;
    best = lines;
  }
  return best;
}

/**
 * Draws a clue's picture as a PNG. tile is the day's tile, as SVG, and
 * labelColour goes with it (tiles.mjs).
 */
export async function drawPicture(clue, tile, labelColour) {
  const label = LABELS[labelColour];
  const fontBuffers = await load();
  const options = {
    font: { fontBuffers, defaultFontFamily: "Caprasimo" },
  };
  const measure = (text, size) => {
    const svg = document(`<text y="300" font-size="${size}">${text}</text>`);
    const resvg = new Resvg(svg, options);
    const width = resvg.getBBox()?.width ?? 0;
    resvg.free();
    return width;
  };

  const length = `(${enumeration(clue.answer)})`;
  const words = clueWords(clue.clue).map(escape);
  // Widths at size 100, which scale.
  const widths = words.map((word) => measure(word, 100));
  // The length stays with the last word.
  const space = 24;
  const lengthWidth = measure(length, 100 * SMALL);
  widths[widths.length - 1] += space + lengthWidth;

  const inside = SIGN.width - 2 * (SIGN.border + SIGN.side);
  const linesAt = (size) =>
    breakLines(
      widths.map((width) => (width * size) / 100),
      (space * size) / 100,
      inside,
    );
  // Two lines look best, if that doesn't make the clue much smaller.
  let size = MAX_SIZE;
  while (size > TWO_LINE_SIZE && !(linesAt(size)?.length <= 2)) size -= 2;
  if (!(linesAt(size)?.length <= 2)) {
    size = MAX_SIZE;
    const fits = (lines) =>
      lines && lines.length * size * LINE_HEIGHT <= MAX_TEXT_HEIGHT;
    while (size > MIN_SIZE && !fits(linesAt(size))) size -= 2;
  }
  let lines = linesAt(size);
  lines ??= [words.map((_, i) => i)];

  const textHeight = lines.length * size * LINE_HEIGHT;
  const signHeight = textHeight + SIGN.top + SIGN.bottom + 2 * SIGN.border;
  const labelTop = (HEIGHT - (LABEL.height + signHeight - LABEL.overlap)) / 2;
  const signTop = labelTop + LABEL.height - LABEL.overlap;
  const x = (WIDTH - SIGN.width) / 2;
  const middle = WIDTH / 2;

  const box = (x, y, width, height, radius, attributes) =>
    `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${radius}" ${attributes}/>`;
  const text = lines.map((line, i) => {
    const y = signTop + SIGN.border + SIGN.top + (i + 0.5) * size * LINE_HEIGHT;
    const content = line.map((word) => words[word]).join(" ");
    const last =
      i === lines.length - 1
        ? ` <tspan font-size="${size * SMALL}" fill="${QUIET}">${length}</tspan>`
        : "";
    return `<text x="${middle}" y="${y + size * 0.34}" font-size="${size}" text-anchor="middle">${content}${last}</text>`;
  });

  const defs = `<defs><pattern id="tiles" patternUnits="userSpaceOnUse" x="${middle - TILE / 2}" y="${HEIGHT / 2 - TILE / 2}" width="${TILE}" height="${TILE}">${tile.replace(/width="\d+" height="\d+"/, `width="${TILE}" height="${TILE}"`)}</pattern></defs>`;
  const half = SIGN.border / 2;
  const svg = document(
    [
      `<path fill="url(#tiles)" d="M0 0h${WIDTH}v${HEIGHT}H0z"/>`,
      box(x, signTop + 10, SIGN.width, signHeight, 44, 'opacity=".13"'),
      box(
        x + half,
        signTop + half,
        SIGN.width - SIGN.border,
        signHeight - SIGN.border,
        44 - half,
        `fill="${CANVAS}" stroke="${WHITE}" stroke-width="${SIGN.border}"`,
      ),
      box(
        middle - LABEL.width / 2 + half,
        labelTop + half,
        LABEL.width - SIGN.border,
        LABEL.height - SIGN.border,
        (LABEL.height - SIGN.border) / 2,
        `fill="${label.fill}" stroke="${WHITE}" stroke-width="${SIGN.border}"`,
      ),
      `<text x="${middle}" y="${labelTop + LABEL.height / 2 + LABEL.size * 0.32}" font-size="${LABEL.size}" fill="${label.text}" text-anchor="middle">Cryptic SG</text>`,
      `<g fill="${INK}">${text.join("")}</g>`,
    ].join(""),
    defs,
  );
  const resvg = new Resvg(svg, options);
  const image = resvg.render();
  const png = image.asPng();
  image.free();
  resvg.free();
  return png;
}
