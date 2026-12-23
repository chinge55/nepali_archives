"""The PDF editions of a work, as the text page and the PDF viewer list them."""


def edition_display_label(edition):
    label = edition["label"]
    if edition.get("kind") == "typeset" and "डिजिटल संस्करण" not in label:
        return label + " — डिजिटल संस्करण"
    return label


def pdf_editions(meta):
    """(file, folder of its viewer, label) of each edition, the primary one first."""
    primary = meta.get("formats", {}).get("pdf")
    if not primary:
        return []
    editions = meta.get("source", {}).get("pdf_editions") or []
    named = {edition["file"]: edition for edition in reversed(editions)}
    choices = [(primary, "pdf/", edition_display_label(named[primary]) if primary in named else "मूल पृष्ठ")]
    for edition in editions:
        if edition["file"] not in {choice[0] for choice in choices}:
            choices.append((edition["file"], f'pdf/{edition["id"]}/', edition_display_label(edition)))
    return choices
