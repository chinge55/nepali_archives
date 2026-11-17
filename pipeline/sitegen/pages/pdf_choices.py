"""Progressively enhanced PDF edition picker shared by text and PDF readers."""

from ..text import esc


_ICON_START = ('<svg class="action-icon" width="18" height="18" viewBox="0 0 24 24" '
               'fill="none" stroke="currentColor" stroke-width="1.6" '
               'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">')
BOOK_ICON = (_ICON_START + '<path d="M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1Zm0 0v14"/></svg>')
DOWNLOAD_ICON = (_ICON_START + '<path d="M12 3v12m-4-4 4 4 4-4M5 17v4h14v-4"/></svg>')


def edition_display_label(edition):
    label = edition["label"]
    if edition.get("kind") == "typeset" and "डिजिटल संस्करण" not in label:
        return label + " — डिजिटल संस्करण"
    return label


def pdf_edition_picker(meta, *, reader_base="pdf/", file_base="", current_file=None):
    primary = meta.get("formats", {}).get("pdf")
    editions = meta.get("source", {}).get("pdf_editions") or []
    if not primary:
        return ""
    primary_edition = next((e for e in editions if e["file"] == primary), None)
    choices = [(primary, reader_base,
                edition_display_label(primary_edition) if primary_edition else "मूल पृष्ठ")]
    seen = {primary}
    for edition in editions:
        filename = edition["file"]
        if filename not in seen:
            choices.append((filename, reader_base + edition["id"] + "/",
                            edition_display_label(edition)))
            seen.add(filename)
    if len(choices) < 2:
        return ""
    current = next((c for c in choices if c[0] == current_file), choices[0])
    options, fallback = [], []
    for filename, reader, label in choices:
        direct = file_base + filename
        selected = " selected" if filename == current[0] else ""
        options.append(f'<option value="{esc(reader)}" data-download="{esc(direct)}"{selected}>{esc(label)}</option>')
        fallback.append(f'<li>{esc(label)}: <a href="{esc(reader)}">PDF हेर्नुहोस्</a> · '
                        f'<a href="{esc(direct)}" download>डाउनलोड</a></li>')
    return (
        '<div class="pdf-choice">'
        '<div class="pdf-choice-controls" hidden>'
        '<label>PDF संस्करण<select class="pdf-edition">' + "".join(options) + '</select></label>'
        '<div class="pdfacts">'
        f'<a class="pdfread pdf-choice-view" href="{esc(current[1])}">{BOOK_ICON} PDF हेर्नुहोस्</a>'
        f'<a class="pdfread pdf-choice-download" href="{esc(file_base + current[0])}" download>{DOWNLOAD_ICON} PDF डाउनलोड</a>'
        '</div></div><ul class="pdf-choice-fallback">' + "".join(fallback) + '</ul></div>'
    )
