#!/usr/bin/env python3
"""Plain-assert spec for crop-check alignment, materialize helpers and result layout rules."""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from archive_ocr.book_crops import OcrWord, align_section, classify, parse_tsv, skeleton
from archive_ocr.book_materialize import curly
from archive_ocr.book_prompts import SectionResult, VerifierResult, contract_problems


def words(*texts: str) -> list[OcrWord]:
    return [OcrWord(5, (i * 100, 10, 90, 40), t) for i, t in enumerate(texts)]


def main() -> None:
    assert skeleton("तपाईं") == skeleton("तपाई") == skeleton("तपाइँ".replace("इँ", "ई"))
    assert classify("तपाईं", "तपाई") == "nasal"
    assert classify("रामवाण", "रामबाण") == "ba"
    assert classify("झैँ", "भैँ") == "jha"
    assert classify("सिङ्को", "सिङ्गो") == "nga"

    text = "म तपाईं रामवाण झैँ हिँडें ।"
    items = align_section("s", text, words("म", "तपाई", "रामबाण", "भैँ", "हिँडें", "।"))
    found = {(i.text, i.tesseract, i.kind) for i in items}
    assert found == {("तपाईं", "तपाई", "nasal"), ("रामवाण", "रामबाण", "ba"), ("झैँ", "भैँ", "jha")}, found
    assert all(text[i.offset:].startswith(i.text) for i in items)

    # A short unaligned run is reported only when its confusable marks differ.
    items = align_section("s", "एक जुझेझैँ दुई", words("एक", "जुभझेभैँ", "दुई"))
    assert [(i.kind, i.text) for i in items] == [("unaligned", "जुझेझैँ")]
    items = align_section("s", "एक ब्रह्मा दुई", words("एक", "ब्रहमा", "दुई"))
    assert items == []
    assert align_section("s", "एक जुझेझैँ दुई", words("एक", "जुभझेभैँ", "दुई"), False) == []

    header = "\t".join(["level", "page_num", "block_num", "par_num", "line_num", "word_num",
                        "left", "top", "width", "height", "conf", "text"])
    tsv = header + "\n5\t1\t1\t1\t1\t1\t10\t20\t30\t40\t91\tशब्द\n5\t1\t1\t1\t1\t2\t50\t20\t30\t40\t-1\t \n"
    assert [(w.text, w.box) for w in parse_tsv(3, tsv)] == [("शब्द", (10, 20, 30, 40))]

    assert curly("'ञ' र \"हो\"") == "‘ञ’ र “हो”"
    assert curly("(\"x\")") == "(“x”)"

    base = dict(contract_version="book-agent/v1", task_id="t", source_pages=[3])
    good = SectionResult(**base, section_id="s", title_printed="शीर्षक",
                         text="पहिलो ‘अनुच्छेद’ ।\n\nसगुन\nलायकुसाल", numbering_mode="none")
    assert contract_problems(good) == []
    titled = good.model_copy(update={"text": "शीर्षक\n\nपहिलो अनुच्छेद ।"})
    assert any("title" in p for p in contract_problems(titled))
    quoted = good.model_copy(update={"text": "पहिलो 'अनुच्छेद' ।"})
    assert any("ASCII" in p for p in contract_problems(quoted))

    repair = dict(issue_id="i1", verdict="repaired", explanation="ink", replacement_text="गो", page=3)
    bare = VerifierResult(**base, issues=[repair])
    assert any("original_text" in p for p in contract_problems(bare))
    full = VerifierResult(**base, issues=[dict(repair, section_id="s", original_text="गे")])
    assert contract_problems(full) == []
    try:
        VerifierResult(**base, issues=[dict(issue_id="i2", verdict="source_correct", explanation="ok",
                                            page=3, original_text="x")])
    except ValueError:
        pass
    else:
        raise AssertionError("original_text accepted on an unrepaired issue")
    print("OK: crop-check, materialize and layout-contract spec passes")


if __name__ == "__main__":
    main()
