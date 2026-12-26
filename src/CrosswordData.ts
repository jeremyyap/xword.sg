export type CrosswordData = {
  title: string;
  dimensions: {
    width: number;
    height: number;
  };
  puzzle: Array<Array<CellData>>;
  solution: Array<Array<string>>;
  acrossClueNumbers: Array<number>;
  acrossClues: { [key: number]: string };
  downClueNumbers: Array<number>;
  downClues: { [key: number]: string };
  mappedAcrossClues: Array<Array<number | null>>;
  mappedDownClues: Array<Array<number | null>>;
};

export type CellData =
  | string
  | number
  | {
      cell: number;
      style: {
        shapebg: string;
      };
    };

export type CellSelection = {
  row: number;
  col: number;
  horizontal: boolean;
};

// A puzzle file in ipuz format (https://www.ipuz.org), as published.
export type IpuzData = {
  origin: string;
  version: string;
  kind: Array<string>;
  copyright?: string;
  author: string;
  publisher?: string;
  title: string;
  intro?: string;
  // Shown after the solve, as plain text: the "Did you know?" line.
  explanation?: string;
  difficulty?: string;
  block?: string;
  empty: string;
  dimensions: {
    width: number;
    height: number;
  };
  puzzle: Array<Array<CellData>>;
  clues: {
    Across: Array<[number, string]>;
    Down: Array<[number, string]>;
  };
  solution: Array<Array<string>>;
};
