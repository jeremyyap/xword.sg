// The floor tiles, in public-cryptic/tiles/, one for each day of the week,
// from Sunday. Shared by the player and the share pictures. The label is the
// colour of the "Cryptic SG" sign, which stands out from the tile's main one.
const TILES = [
  { name: "blossom", label: "yellow" },
  { name: "star", label: "red" },
  { name: "flower", label: "blue" },
  { name: "clover", label: "red" },
  { name: "daisy", label: "blue" },
  { name: "leaves", label: "yellow" },
  { name: "rings", label: "blue" },
];

// The tile for a clue's date (yyyy-MM-dd).
const tileFor = (date) => TILES[new Date(date).getUTCDay()];

export const tilePath = (date) => `tiles/${tileFor(date).name}.svg`;
export const labelColour = (date) => tileFor(date).label;
