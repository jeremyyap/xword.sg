// The floor tiles, in public-cryptic/tiles/, one for each day of the week,
// from Sunday. Shared by the player and the share pictures. The "Cryptic SG"
// sign and the round buttons beside it are in the two colours that aren't the
// tile's main one.
const TILES = [
  { name: "blossom", sign: "yellow", buttons: "blue" },
  { name: "star", sign: "red", buttons: "yellow" },
  { name: "flower", sign: "blue", buttons: "yellow" },
  { name: "clover", sign: "red", buttons: "blue" },
  { name: "daisy", sign: "blue", buttons: "yellow" },
  { name: "leaves", sign: "yellow", buttons: "red" },
  { name: "rings", sign: "blue", buttons: "red" },
];

// The tile for a clue's date (yyyy-MM-dd).
const tileFor = (date) => TILES[new Date(date).getUTCDay()];

export const tilePath = (date) => `tiles/${tileFor(date).name}.svg`;
export const signColour = (date) => tileFor(date).sign;
export const buttonColour = (date) => tileFor(date).buttons;
