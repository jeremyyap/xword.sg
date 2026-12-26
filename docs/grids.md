# Building your own grids

You don't need an account or the Xword SG word list to build crossword grids
with this repo. You need Node 26 (nothing to install: the script uses only
Node's built-in modules) and a word list.

The web builder at https://xword.jeremyy.dev/builder/ does the same in a
browser, with no login; this guide is for working in a terminal, or with an
AI assistant that can run commands.

## 1. Get a word list

[Spread the Wordlist](https://www.spreadthewordlist.com) is free for
non-commercial use (CC BY-NC-SA 4.0: credit it, and share any list you
make from it under the same licence). Download `spreadthewordlist_caps.dict`
from its site, or use the copy in this repo,
`public/wordlists/spreadthewordlist.dict`.
Each line is `WORD;score`: 50 is a good entry, 40s are usable, lower ones
are poor. Any list in that format works.

## 2. Build a grid

```sh
git clone https://github.com/jeremyyap/xword-sg.git
cd xword-sg
export XWORDSG_WORDS=public/wordlists/spreadthewordlist.dict

node scripts/grid.ts check "#..../...../LAKSA/...../....#"
node scripts/grid.ts fill  "#..../...../LAKSA/...../....#" --clean --tries 5
node scripts/grid.ts list  "#..../ELOPE/LAKSA/...../....#" --clean
node scripts/grid.ts count "K.A.U"
node scripts/grid.ts save  "#COAT/ERASE/LAKSA/KNEEL/SENT#" laksa.json --author "Your Name"
```

A grid is its rows joined by `/`: letters, `.` for an empty square, `#` for
a block. `check` shows each answer and how many words still fit it (a dead
end has none). `fill` samples complete fills, each avoiding the words of the
last; `--avoid WORD,WORD` steers away from words you don't want. `list`
shows every fill when only a few squares are open. If past answers are
at `~/wordlists/past-clues.json` (from `cli.mjs pull`, or `--past FILE`),
those used in the last 3 months rank lower and show their penalty, e.g.
`ABORT 55-12`; each fill says how many recent repeats it has. `save` writes an
[ipuz](https://www.ipuz.org) file: open it in the web builder (Open, then
choose the file) to write the clues, or in any app that reads ipuz.

`node scripts/grid.ts --help` lists every option.

## 3. With an AI assistant

The solver is good at the part language models are bad at (making every
crossing spell a word), and a model is good at the part the scores miss
(taste). An assistant that can run commands, such as Claude Code, can use
the script directly. A prompt to start from:

> Help me build a 5×5 crossword (or say the size) using
> `node scripts/grid.ts` in this repo, with the word list in
> `$XWORDSG_WORDS`. Run `node scripts/grid.ts --help` first.
>
> - Start from a block pattern that's symmetric (180° rotation), with no
>   answers shorter than 3 letters, and check it with `check`.
> - If I give a theme or seed entries, place them first and `check` that
>   every crossing still has matches.
> - Use `fill --clean` to sample fills, and `list` once few squares are
>   left. Don't fill letters yourself without checking them with the script.
> - Judge the fills, not just their scores: reject partial phrases (ICAME,
>   BADAT), abbreviations, obscure names and crosswordese, and pass the ones
>   you reject to `--avoid`. Prefer lively, familiar entries.
> - Show me the two or three best grids with every answer, say why you'd
>   pick each, and `save` the one I choose with `--author`.

The script never changes your word list; edit the file yourself (or have
the assistant suggest changes for you to make) to rescore or add words.
