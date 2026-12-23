# Covers of the collections

Drawn for this archive. None is the original cover of its book, and every page that shows one says
so. `<collection slug>.svg` is the drawing; `<collection slug>.json` is its record:

- `ground`: the colour shown until the drawing arrives, on which the title must be readable (take the one
  that lies under the title); `title`, `author`: where the words stand on
  the 500×700 drawing (`box` is left, top, width), their size, side and colour. The words are real
  text set by the page, never part of the drawing.
- `by` (only where needed): the words that stand in the author's place, when the name alone would claim
  too much, as for the one essay we hold of an anthology by several writers.
- `about`, `about_en`: what the book is. `line`, `from`: the author's line the cover rests on, and its work.
- `evidence`: each thing shown, the line it rests on, and the work that line is in.
- `choices`: what is imagined and is not in the book.

Each cover was drawn after reading the whole book, and then compared with the book by somebody who
had not drawn it. `pipeline/tests/test_covers.py` checks every quoted line against the archive's
text; when a text is corrected, correct the quote here too. How to draw one: `skills/draw-cover/SKILL.md`.

A collection without a drawing has a cover set in type. If the first edition's cover is found and is
free to publish, it may take the place of ours.
