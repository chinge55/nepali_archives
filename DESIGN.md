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
38rem. Reading, typing and about pages use 44rem; the calendar 46rem;
poetry writing 52rem; catalogue, OCR and statistics pages 60rem; PDF viewers 64rem.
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

Catalogue entries have no enclosing box. Search uses the archive's familiar 9px
corners; small genre chips use 2px corners. Focus outlines remain conspicuous.

## Components

- Header: original logo and dark ink on paper, muted navigation, amber active links; the shared masthead and footer retain their outer frame while the theme control remains easy to reach on phones.
- Search: visible label, paper background, at least 48px height, amber focus outline. The homepage field uses a 64px minimum height, .95rem vertical padding and a 2px amber-muted border for slightly greater prominence.
- Catalogue entries: wrapping titles, original genre colors, short descriptions and counts.
- Authors page: the line portraits stand shoulder to shoulder on one rule, each a link to its entry below; authors without a drawing are named beneath. An entry is a portrait standing on the rule (220px, 124px on phones), the name, years marked सन्, one paragraph and links to a few works. An author without a proven likeness is shown by a line of their own writing instead of a face, never by a placeholder.
- Portraits: our own ink drawings in `assets/authors/`, about 2 KB each, black on a cream cut-out so that they work on both themes. No photographs.
- Theme toggle: SVG sun/moon within a 44px target on every page; respects saved and system preferences.
- Navigation: skip-to-content link and active-page indication on every generated page.
- Reader actions: matching inline SVG book/download icons and at least 44px targets for chapter navigation, downloads and PDF zoom. Enlarged scans pan within their viewer without widening the page; zoom controls indicate their limits.
- Printing: omit shared navigation, theme and skip controls.

## Do's and Don'ts

- Preserve the existing colors, typography, logo and quiet atmosphere.
- Improve discovery through hierarchy, spacing and clear controls.
- Inherit shared palette tokens so catalogue and reading pages remain coherent.
- Keep literary source text, routes, downloads and search behavior intact.
- Keep author → work → chapter ancestry visible in linked breadcrumbs and introductions.
- On the homepage, keep the hero uncluttered: large heading, factual introduction, prominent search and quiet downward archive link. Put authors, genres and collections below, with counts alongside their sections.
- Keep the public-domain heritage catalogue distinct from author contributions.
- Do not replace the archive identity with a different brand palette or masthead.
