import { getDay, parseISO } from "date-fns";

// The floor tiles in the header, in public-cryptic/tiles/: one for each day
// of the week, from Sunday.
const TILES = [
  "blossom",
  "star",
  "flower",
  "clover",
  "daisy",
  "leaves",
  "rings",
];

// The tiles for a clue's date (yyyy-MM-dd), as a CSS image.
export const tilesFor = (date: string) =>
  `url("/tiles/${TILES[getDay(parseISO(date))]}.svg")`;
