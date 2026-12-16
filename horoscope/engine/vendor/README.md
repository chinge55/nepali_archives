# Vendored dependency

`astronomy.mjs` is the ES-module build of **astronomy-engine 2.1.19** by Don
Cross (<https://github.com/cosinekitty/astronomy>), copied unmodified from the
npm package's `esm/astronomy.js`. It is MIT licensed; the licence text is the
header of the file and must stay there.

It is vendored, like `assets/pdfjs/`, so that builds need no package install.
To update: replace the file with the same path from a newer release, update
the version above, and run `node --test horoscope/engine/tests/*.mjs`.
