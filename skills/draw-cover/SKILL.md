---
name: draw-cover
description: Draw a cover for a collection (published book) of the archive - read the whole book, find its essence, draw it as a light SVG that rests on the author's own lines, and have it checked by somebody who did not draw it. Use when a collection needs a cover or a cover must change. Read AGENTS.md and DESIGN.md first.
---

# Draw the cover of a collection

A cover has a pulse: it makes a reader want to open the book, and it belongs to this book and no
other. A neat little object in a frame does not do that. It must also be true: this is an archive,
and a reader must never be misled about a book. A book with no line to draw from keeps its cover
set in type.

Give each book to one artist who does nothing else, and the check to somebody who drew nothing.

## 1. Read, then find the essence

Read every text of the collection, the title piece twice. Say in one sentence what the book is
about: its feeling, its quarrel, its laugh or wound. Then find the image, best of all in the
author's own words, that carries it. Titles mislead: the pomegranate of दाडिमको रूखनेर is in flower,
not in fruit.

## 2. Truth

- Every person, object, place, weather and time of day rests on a line of the text. Copy the line,
  never retype it. How it is shown is free: scale, crop, colour, exaggeration, what is left out.
- A quote must mean what you use it for: who speaks, about whom, in earnest or in irony?
- Dress, houses and tools the text does not describe must be right for Nepal at that time. Leave out
  what you cannot make sure of. No Himalaya, flag, stupa or topi for flavour.
- Never invent the face of a real person. The "I" of a poem or an essay is taken for the author:
  turn that figure away, or use the archive's own portrait (`assets/authors/`) unaltered.
- Your own drawing only; do not trace or imitate a cover, painting or photograph.
- Nothing sexual, nothing that degrades a person, a caste, a faith or a body.

## 3. Draw

- `viewBox="0 0 500 700"`, bled to all four edges, 3 to 6 flat colours, like a screen print or a
  woodcut. The palette comes from the mood of the book and differs from its neighbours on the shelf.
- Figures live: weight, tilt, hands that do something, a face that feels something. Uneven, cut
  edges are welcome; pictogram people, clip art and perfect symmetry are not.
- One strong shape must still read at 105 px wide, the size on a phone.
- Leave calm places for the title and the author. Put no letters in the drawing.
- Only paths, basic shapes, groups, clip paths and masks. At most 4.5 KB after `gzip -9`.
- Rough out two different ideas, choose one, and look at it again and again at 440, 170 and 105 px.

## 4. Record

Save `assets/covers/<collection slug>.svg` and `<collection slug>.json`, in the form described in
`assets/covers/README.md`. `about` is two or three plain Nepali sentences on the book, not on the
cover: what the title piece does, then what else the book holds.

## 5. Check, by somebody who did not draw it

1. Look at the picture before reading anything, at all three sizes. Write down the story you see and
   every way it could be misread: a wound, Death, a widow's bare wrist, a crude joke. Count fingers.
2. Read the title piece and enough of the rest. Is that the book's story, in the book's tone?
3. Check that every quote is exact and means what is claimed, and read `about` as a strict editor.
4. Report what must change and what would only be nicer. Repair, and have the repair checked.

Then run `python3 -m unittest pipeline/tests/test_covers.py`, build the site and look at
`/collections/<slug>/` and `/collections/` on a wide screen and a phone, light and dark
(`verify-site-change` skill). Show the cover to the maintainer before committing it.
