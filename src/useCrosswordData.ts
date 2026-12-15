import { useMemo } from "react";
import type { CrosswordData, IpuzData } from "./CrosswordData";
import { getClueNumber } from "./gridUtils";

export default function useCrosswordData(data: IpuzData): CrosswordData {
  return useMemo(() => {
    const { height, width } = data.dimensions;
    const acrossClueNumbers = data.clues.Across.map((clue) => clue[0]);
    const mappedAcrossClues: Array<Array<number | null>> = Array.from(
      {
        length: height,
      },
      () => new Array(width).fill(null),
    );

    Array.from({ length: height }, (_, i) => i).forEach((row) => {
      let lastClueNumber: number | null = null;
      Array.from({ length: width }, (_, i) => i).forEach((col) => {
        if (data.puzzle[row][col] === "#") {
          lastClueNumber = null;
        }
        const clueNumber = getClueNumber(data.puzzle[row][col]);
        lastClueNumber = lastClueNumber ?? clueNumber;

        mappedAcrossClues[row][col] = lastClueNumber;
      });
    });

    const downClueNumbers = data.clues.Down.map((clue) => clue[0]);
    const mappedDownClues: Array<Array<number | null>> = Array.from(
      {
        length: height,
      },
      () => new Array(width).fill(null),
    );

    Array.from({ length: width }, (_, i) => i).forEach((col) => {
      let lastClueNumber: number | null = null;
      Array.from({ length: height }, (_, i) => i).forEach((row) => {
        if (data.puzzle[row][col] === "#") {
          lastClueNumber = null;
        }
        const clueNumber = getClueNumber(data.puzzle[row][col]);
        lastClueNumber = lastClueNumber ?? clueNumber;

        mappedDownClues[row][col] = lastClueNumber;
      });
    });

    const { title, dimensions, puzzle, solution } = data;
    const acrossClues = Object.fromEntries(data.clues.Across);
    const downClues = Object.fromEntries(data.clues.Down);

    return {
      title,
      dimensions,
      puzzle,
      solution,
      acrossClueNumbers,
      acrossClues,
      downClueNumbers,
      downClues,
      mappedAcrossClues,
      mappedDownClues,
    };
  }, [data]);
}
