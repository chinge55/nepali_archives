---
name: Nepali Archives
description: Warm paper, amber accents and quiet Nepali typography throughout the archive.
colors:
  primary: "#8a5a00"
  paper: "#fbfaf7"
  ink: "#1a1a1a"
  muted: "#6b675e"
  rule: "#e3ded3"
  wash: "color-mix(in srgb, #8a5a00 7%, #fbfaf7)"
  dark-paper: "#15140f"
  dark-ink: "#e7e3da"
  dark-muted: "#9a948a"
  dark-rule: "#2c2a22"
  dark-wash: "color-mix(in srgb, #e0b65f 7%, #15140f)"
  dark-link: "#d8b15f"
  link: "#6a4b16"
  dark-accent: "#e0b65f"
typography:
  body:
    fontFamily: "Noto Serif Devanagari, Mukta, Kalimati, Georgia, Times New Roman, serif"
    fontSize: "19px"
    lineHeight: 1.85
  headline:
    fontFamily: "Noto Serif Devanagari, Mukta, Kalimati, Georgia, Times New Roman, serif"
    fontSize: "2.35rem"
    fontWeight: 700
    lineHeight: 1.5
  home-display:
    fontFamily: "Noto Serif Devanagari, Mukta, Kalimati, Georgia, Times New Roman, serif"
    fontSize: "clamp(2.8rem, 5.8vw, 4.4rem)"
    fontWeight: 700
    lineHeight: 1.45
  home-display-mobile:
    fontFamily: "Noto Serif Devanagari, Mukta, Kalimati, Georgia, Times New Roman, serif"
    fontSize: "clamp(2.45rem, 9vw, 3.6rem)"
    fontWeight: 700
    lineHeight: 1.45
  title:
    fontFamily: "Noto Serif Devanagari, Mukta, Kalimati, Georgia, Times New Roman, serif"
    fontSize: "1.15rem"
    fontWeight: 600
    lineHeight: 1.6
  mobile-headline:
    fontFamily: "Noto Serif Devanagari, Mukta, Kalimati, Georgia, Times New Roman, serif"
    fontSize: "2rem"
    fontWeight: 700
    lineHeight: 1.5
  navigation:
    fontFamily: "Noto Serif Devanagari, Mukta, Kalimati, Georgia, Times New Roman, serif"
    fontSize: "0.88rem"
    lineHeight: 1.85
  label:
    fontFamily: "Noto Serif Devanagari, Mukta, Kalimati, Georgia, Times New Roman, serif"
    fontSize: "0.8rem"
    lineHeight: 1.85
rounded:
  search: "9px"
  chip: "2px"
spacing:
  compact: "0.8rem"
  section: "2.5rem"
  shared-frame-width: "60rem"
  home-discovery-width: "38rem"
components:
  catalogue-link:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    padding: "1rem 0"
  search-field:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.search}"
    padding: "0.6rem 0.8rem"
    height: "48px"
---

# Design System: Nepali Archives

## Overview

Preserve Nepali Archives' warm, quiet reading atmosphere while making its
catalogue easier to search and browse. The paper background, amber accents,
existing genre colors, logo and Nepali serif type are part of the identity.
The user explicitly chose to retain this identity after reviewing the first draft.

Shared navigation, typography, focus, theme controls and page spacing apply to
every public page through `assets/site/archive.css`. The palette comes directly
from `assets/site/style.css`. The shared frame gives the masthead and footer a
stable 60rem measure while each page chooses an inner reading or working measure.
`assets/site/catalogue.css` adds compact browsing layouts; literary text formatting
and tool-specific controls remain intact.

## Colors

Warm paper, dark ink and amber focus accents are shared with the archive.
Light-mode links use brown `#6a4b16`; dark-mode links use gold `#d8b15f`.
Keep the existing genre colors on category titles in both themes. Header and
body share the same paper background; avoid a contrasting masthead band.
Hover surfaces mix seven percent of the current accent into the background.
A drawer that lies over the page, such as the explanation or the help of the चिना, has a
paper of its own (`--over`), a shade away from the page, so that one sees where it begins.

## Typography

Use the existing self-hosted Noto Serif Devanagari and established fallback stack.
Base type is 19px, reduced to 17px up to 480px. Page titles use 2.35rem with
1.5 line height; section headings use 1.15rem, weight 600 and 1.6 line height.
The homepage display uses `clamp(2.8rem, 5.8vw, 4.4rem)` on wider screens and
`clamp(2.45rem, 9vw, 3.6rem)` on phones, with 1.45 line height. Let Nepali titles
wrap naturally.
These tokens describe shared chrome. Calendar metadata, scan controls, editor
annotations and charts retain component-specific sizes in their own stylesheets;
they are not additional global type steps.

## Layout

The shared masthead and footer use a 60rem outer frame across widths; page content
uses its own measure. Homepage introduction is capped at 37rem and search at
38rem. Reading, typing and about pages use 44rem;
poetry writing 52rem; catalogue, calendar, चिना, OCR and statistics pages 60rem; PDF viewers 64rem.
These are maximum widths, not fixed widths. Preserve
verse line spacing, hanging indents and stanza numbering. The homepage opens with
a spacious, centered, scrollable hero: the two-line heading “नेपाली साहित्य,
सबैका लागि।”, a factual explanatory sentence, prominent search and a quiet
downward “अभिलेख हेर्नुहोस्” link. The hero uses a responsive minimum height,
not a fixed viewport, so short screens, zoom and search results can grow naturally.
Search results appear directly beneath the input and examples. The archive begins
below the hero with authors and their counts, keeping heritage and contributions
distinct, then genres and collections. Catalogue shelves
and author indexes become one column at 760px; browse links become a two-column
grid at 480px. Author pages offer genre jump links and expandable collection
details when available. Author, work and chapter introductions share a thin rule,
space and linked ancestry. Keep descriptive copy near 65ch. The theme control
stays full-size at the top right on phones.

## Elevation & Depth

Use whitespace and subtle neutral rules. Keep the page flat and calm.

## Shapes

Tiles have 4px corners and a hairline border; rows of works have no enclosing box. Search uses the archive's familiar 9px
corners; small genre chips use 2px corners. Focus outlines remain conspicuous.

## Components

- Header: original logo and dark ink on paper, muted navigation, amber active links; the shared masthead and footer retain their outer frame while the theme control remains easy to reach on phones.
- Search: visible label, paper background, at least 48px height, amber focus outline. The homepage field uses a 64px minimum height, .95rem vertical padding and a 2px amber-muted border for slightly greater prominence.
- Listing pages (home, authors, genres, collections, metres and each of their members) share one design, built from `pipeline/sitegen/listing.py`:
  - Head: the path from गृह, the title, one line of facts, a paragraph where there is something to say, then one rule. A collection carries its drawn cover, with what the book is, the author's line behind the cover and the note that the drawing is ours; without a drawn cover it carries its author's portrait, small.
  - Two kinds of things to press. A place to enter (author, genre, collection, metre) is a tile: the whole surface is the link, faintly tinted, with the name in link colour and the number of works; it darkens under the pointer or finger. A work to read is a row. The previous and next work, chapter or author use the tile surface too. Tools and paths are plain links.
  - Author tiles carry the portrait standing on a rule. Genre tiles take their genre colour. A collection is a book with a cover: our own drawing where there is one, otherwise set in type in the colour of its main genre. A metre on the home page is its wave, a line of verse written in it with the name of the poet, and what its own name means; which ones stand there is `HOME_METRES`.
  - Rows: the contents page of a book. Title, dotted leader, then the reading time. Two columns on wide screens, at least 40px high on phones. Search results and the chapters of a long work are the same rows.
  - How a metre moves (`pipeline/sitegen/beat.py`): one stroke of a reed pen, half a wave for every syllable, a गुरु exactly twice as wide and twice as high as a लघु because it is twice as long to say, and a gap where the breath falls. It is measured, never decoration: it is drawn from a real verse (`assets/chhanda/beats.json`), so waves can be compared with one another. Where only the syllables are counted (झ्याउरे, सवाई) all waves are alike; free verse has none. It stands still: no animation, sound or script.
  - The metres page is rows too, not tiles: the name and what it means, one line of verse written in that metre, its wave, the number of works. Within each family they run from the shortest line in time to the longest, so the waves grow down the page. At the top one verse is spread out in time: each syllable stands under its own wave in the room it takes to say, the headline drawn on through the word. The page of a metre shows its own verse the same way. The meaning of a name stands only where a dictionary gives it; its source is in `guides.json`.
  - Every list of works is set this way whatever the genre, titles alone; the reviewed description of a work stands on its own page, in search results and under the few works suggested first.
  - Tools: a list longer than twenty works has a full-width search field on top of the works it searches and an index of its groups beside it (along the top on phones, where its first item leads back to the field). A shorter list has neither.
  - The four ways in (लेखक, विधा, सङ्ग्रह, छन्द) link to one another from each of their index pages; on the home page each has its own part.
  - Numbers in the interface are Devanagari. Reading time is written ३ मिनेट, from ninety minutes in घण्टा.
- Authors page: at the top the heritage writers whose face we know stand together in one picture: one line on one rule, shoulder to shoulder, by birth, heads of one size, the middle ones in front, without names; each is a link to its entry below, and the page says that the picture is put together from separate drawings. How each stands is in `HEADS` and `BEHIND` (`pipeline/sitegen/pages/authors.py`); a new portrait needs a line there. Only they stand there: whoever gave their own works to the archive has a section after them and is never placed among them. An entry is a portrait standing on the rule (220px, 124px on phones), the name, years marked सन्, one paragraph and links to a few works. An author without a proven likeness is shown everywhere by the same drawing, `default.svg`: a reader whose face is behind an open book. The page says that it is a symbol, and the author's own page adds a line of their writing. Never draw an invented face.
- An author's own page: the shared listing with more at the top. The portrait stands beside the name, years and paragraph; then up to three works to start with, side by side and larger, each with its time and description beneath the title; then genres, and inside each genre the books the works were printed in. The search field stands before the suggestions and stays in view down the list, and matching titles come before hits inside the texts. The genre index stands under the portrait. An author with one to three works shows just those. The authors born before and after close the page.
- Portraits: our own ink drawings in `assets/authors/`, about 2 KB each, black on a cream cut-out so that they work on both themes. No photographs.
- Covers: our own full-page drawings in `assets/covers/`, flat colours, at most 4.5 KB each, the title and the author set on them as real text. Expressive, and true: everything shown rests on a line of the book, and each page that shows one says that it is not the original cover. In a list they are fetched half a screen ahead of the reader and after the letters (`NEAR_COVERS` in `pipeline/sitegen/layout.py`), and those far from the screen are not laid out; until its drawing comes a cover stands in its ground colour with its words. How to draw one: `skills/draw-cover/SKILL.md`.
- Theme toggle: SVG sun/moon within a 44px target on every page; respects saved and system preferences.
- Navigation: skip-to-content link and active-page indication on every generated page.
- Top of a work or chapter: the shared page head (title; author, genre, collection and metre on one line; the reviewed description), the rule, then one row of plain links on one line: read the PDF, download it, and the explanation. No boxes, icons or menus stand before the text. The full list of downloads, and the passages of a work in several metres, come after it, and last one small grey line with our address for whoever has seen a mistake.
- We do not emphasise what not to read: a warning that stands out is an invitation. So no list, contents page or search result marks a work or a chapter as difficult.
- Metres in a work: a work in one metre links it in the line of facts. A work in several says "छन्द: मिश्रित", which opens the short list of its metres on the spot, without scrolling or moving the page: one line for each metre, one link for each page it stands on. The name of a metre stands small and grey above the line where the metre changes, and not where the print names it itself. It is an attribute shown by CSS, so it is not part of the text, a copy, the search or the downloads.
- Notice (`notice`): one line in the ordinary text colour beside a short brown stroke, between the row of links and the text, once at the top of the work and not on its sections. The stroke alone makes it noticed. The words are not brown (brown words are links), nothing lies behind them (a highlight), and there is no frame (a button), red, label or icon. It says that reading may feel uncomfortable somewhere and that we do not encourage everything written there. It blocks nothing, blames nobody, and never says where or what. All works carry the same words.
- Question before a work for adults (`adults_only`): stands where the text would be. १८+ and the heading side by side, then in bold the friendly request to turn back for anybody under 18, the notice, and two buttons, of which "no" is the filled one. "No" thanks the reader and leads to the children's books. The text is not in the page until the reader has said yes; then a thin bar with a red edge stays above it.
- Question before one chapter (`adults_chapters`): the same question in the reading column, smaller and without the large १८+, exactly where the chapter begins; the chapters before and after it stand open. "No" leads on to the next chapter. Nothing on the contents page, in lists or in search says that such a chapter exists: a mark there would be an advertisement.
- On catalogue and reading pages this bright red belongs to the age question alone. चिना uses a darker red for its own errors.
- Calendar (`assets/site/patro.css`): a Nepali wall calendar on the archive's paper. The date is large, the day of the English month small in Latin digits, the tithi below it, and Saturday brick red. The full and the new moon are drawn as discs behind their dates, so a year shows the Moon's rhythm; today fills its cell with the accent. The day itself stands beside its month: the date in large type, the Moon as it stands in that tithi (an inline drawing worked out from the tithi, not an ornament) its festivals, the great ones in brick red, and one line for each limb of the panchanga, its end written as people say it (बिहान ७:१३ सम्म). A small dot marks the day of a festival; the names stand below the month, one row each, and the fasts that return every month follow in one quiet line, so that they never bury दशैं or तिहार. On phones the month comes straight after the date. Below follow the twelve months of the year, three to a row, two or one on narrower screens. The month beside the day has its own buttons, the earlier and the later month by name (arrows alone where it is narrow) and आज; they keep their place while the months turn, so that they can be pressed again and again. No script draws a month: every day is a link in a page, and turning only brings another written month to the same place.
- चिना: a form whose labels stand beside their fields, one hairline between them, and next to it the empty chart with what each of its twelve houses means. When the chart is worked out the form folds into one line, so the result appears where the reader already is. Help for reading it stands on the page only when asked for: a house is pressed, a word with a dotted line below it, or "कसरी पढ्ने?" under the chart. On a phone it lies below the pressed house, on a wider screen beside the chart in the place of नवांश; the page does not move, and whoever can read a चिना sees it as it always was.
- कविता लेखन: a sheet, not a form. The page head, then one tinted sheet whose first line says what is being written: स्वतन्त्र, or a metre looked up right there. The list of metres hangs from that line, over the sheet, and scrolls inside itself, with a cut row at its end to show that there is more; each metre stands with a line of verse and its beat in small grey ऽ and । signs. Below the sheet the beat of the line being written fills up, one sign for each syllable, dark for what is written and pale for what is to come, with one short sentence. A departure is brown, never red, and never blocks anything: ≈ stands at the end of such a line, ✓ at the end of one that keeps the beat. In free writing none of this is there. Commands are plain words on one line below; what they open comes there too, and the page does not move.
- The birthplace map is a drawing in our own ink, not a street map: coast and border dark, provinces light, rivers thin, names only where they have room. It fills a phone's screen. The pin stays in the middle and the land moves below it, so no finger covers the place; one sentence below says where the pin stands, and nothing can be chosen before the map has been moved.
- OCR page: shown, not told. One printed phrase above what two OCRs made of it, word below word; then the graph of that book, top to bottom: the nodes are small ink drawings, every line is a real dependency, so one sees the work divide into two, three and twenty-four, meet again, and turn back at a doubt. An agent is a small robot reading its page, the human a person pressing a seal, software a window with a prompt; the same three signs stand beside the words. An agent is never shown by an eye, nor a human by a tool alone. What happens on a level stands beside it, the two human decisions in the accent colour, and beside the plan all pages of the book as small sheets. Then an open book with the five places where a mistake hides. The lines are stretched to the height of the text (`strokes`), so the graph never breaks on a narrow screen. No boxes: these are pictures, not things to press.
- PDF viewer: the same head, the editions as plain links where there are several, and one toolbar (back to the text, download, page, zoom) that stays in view.
- Reader actions: at least 44px targets for chapter navigation, downloads and PDF zoom. Enlarged scans pan within their viewer without widening the page; zoom controls indicate their limits.
- Printing: omit shared navigation, theme and skip controls.

## Do's and Don'ts

- Preserve the existing colors, typography, logo and quiet atmosphere.
- Improve discovery through hierarchy, spacing and clear controls.
- Inherit shared palette tokens so catalogue and reading pages remain coherent.
- Keep literary source text, routes, downloads and search behavior intact.
- Keep author → work → chapter ancestry visible in linked breadcrumbs and introductions.
- On the homepage, keep the hero uncluttered: large heading, factual introduction, prominent search and quiet downward archive link. Below it come three works to start with, then authors, genres, collections and metres as tiles, each part with a link to all of it. The portraits load only when the reader comes near them.
- Keep the public-domain heritage catalogue distinct from author contributions: in every list (genres, collections, metres) the heritage writers come first, however few works they have.
- Do not replace the archive identity with a different brand palette or masthead.
