// The floor tiles, in public-cryptic/tiles/: one for each day of the week,
// from Sunday. Shared by the player and the share pictures.
const TILES = [
  "blossom",
  "star",
  "flower",
  "clover",
  "daisy",
  "leaves",
  "rings",
];

// The path of the tile for a clue's date (yyyy-MM-dd).
export const tilePath = (date) =>
  `tiles/${TILES[new Date(date).getUTCDay()]}.svg`;
