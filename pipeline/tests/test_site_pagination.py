import sys
import unittest
from pathlib import Path


PIPELINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PIPELINE))

from sitegen.text import paginate_work, paginate_sections


class PaginationTests(unittest.TestCase):
    def test_recognized_sections_split_and_keep_subtitle_in_label(self):
        text = (
            "प्रथम सर्ग\nआरम्भ\n\n" + "क" * 4100
            + "\n\nदोस्रो सर्ग\nअन्त्य\n\n" + "ख" * 4100
        )
        pages = paginate_work(text)
        self.assertEqual([p[0] for p in pages], [
            "प्रथम सर्ग — आरम्भ",
            "दोस्रो सर्ग — अन्त्य",
        ])

    def test_substantial_heading_led_front_matter_gets_own_page(self):
        preface = "भूमिका\n\n" + ("लेखकको आफ्नै कुरा। " * 30)
        text = (
            preface + "\n\nप्रथम सर्ग\n\n" + "क" * 4000
            + "\n\nदोस्रो सर्ग\n\n" + "ख" * 4000
        )
        pages = paginate_work(text)
        self.assertEqual(pages[0][0], "भूमिका")
        self.assertIn("लेखकको आफ्नै कुरा", pages[0][1])

    def test_closing_colophons_stay_with_their_canto(self):
        text = ('प्रथम सर्ग\n\n' + 'क' * 4100 + '\n\nइति प्रथम सर्ग'
                + '\n\nद्वितीय सर्ग\n\n' + 'ख' * 4100 + '\n\nइति द्वितीय सर्ग')
        pages = paginate_work(text)
        self.assertEqual([label for label, _ in pages], ['प्रथम सर्ग', 'द्वितीय सर्ग'])
        self.assertTrue(pages[0][1].endswith('इति प्रथम सर्ग'))
        self.assertTrue(pages[1][1].endswith('इति द्वितीय सर्ग'))

    def test_untitled_opening_is_not_shown_under_the_next_chapter(self):
        lost_start = "......साहु चिन्तामा देखिय । " * 200 + "\n\nइति पैह्लो अध्याय समाप्त भो."
        rest = "\n\nदोश्रो अध्याय\n\n" + "क" * 4100 + "\n\nत्रितीय अध्याय\n\n" + "ख" * 4100
        pages = paginate_work(lost_start + rest)
        self.assertEqual([label for label, _ in pages], ["पैह्लो अध्याय", "दोश्रो अध्याय", "त्रितीय अध्याय"])
        self.assertEqual(pages[0][1], lost_start)
        self.assertEqual(paginate_work("मङ्गल पद्य । " * 200 + rest)[0][0], "आरम्भ")
        # A short epigraph still opens the first chapter.
        self.assertEqual(paginate_work("श्री गणेशाय नमः" + rest)[0][0], "दोश्रो अध्याय")

    def test_untitled_opening_takes_its_first_printed_heading(self):
        opening = "समर्पणको पद्य ।\n\n- मोतीराम\n\nप्रस्तावना\n\n" + "नान्दी । " * 100
        text = opening + "\n\n[पहिलो अङ्क]\n\n" + "क" * 4100 + "\n\nदोस्रो अङ्क\n\n" + "ख" * 4100
        self.assertEqual(paginate_work(text)[0][0], "प्रस्तावना")

    def test_closing_line_of_an_act_is_not_a_heading(self):
        text = ("[पहिलो अङ्क]\n\n" + "क" * 4100 + "\n\nपहिलो अङ्क तमाम"
                + "\n\nदोस्रो अङ्क\n\n" + "ख" * 4100)
        pages = paginate_work(text)
        self.assertEqual([label for label, _ in pages], ["[पहिलो अङ्क]", "दोस्रो अङ्क"])
        self.assertTrue(pages[0][1].endswith("पहिलो अङ्क तमाम"))

    def test_joined_act_names_and_interludes_are_chapters(self):
        body = "संवाद । " * 700
        parts = ["प्रथमोंक", "तृतीयोंकको बिष्कम्भक", "पञ्चमोङ्क", "षष्ठोङ्कको प्रवेशक", "सप्तमोऽङ्कः"]
        text = "\n\n".join(f"{name}\n\n{body}\n\n(इति {name})" for name in parts)
        self.assertEqual([label for label, _ in paginate_work(text)], parts)

    def test_number_only_chapters_need_a_complete_run(self):
        body = "उपन्यासको पाठ । " * 400
        def book(names):
            return "भूमिका\n\nलेखकको कुरा ।\n\n" + "\n\n".join(f"{n}\n\n{body}" for n in names)
        def labels(names):
            return [label for label, _ in paginate_work(book(names), balance=True)]
        self.assertEqual(labels(["१", "२", "३"]), ["भूमिका", "भाग १", "भाग २", "भाग ३"])
        self.assertEqual(labels(["एक", "दुई", "तीन"]), ["भूमिका", "एक", "दुई", "तीन"])
        # A gap means the numbers may not be chapters; keep dividing by size.
        self.assertNotIn("चार", labels(["एक", "दुई", "चार", "पाँच", "छ", "सात", "आठ"]))
        # Short works and numbered verses are never divided this way.
        self.assertIsNone(paginate_work(book(["१", "२", "३"])))

    def test_oversized_chapter_divides_at_its_printed_section_numbers(self):
        section = "कथा । " * 4600
        big = "\n\n".join(f"{n}\n\n{section}" for n in ["१", "२", "३", "४", "५", "६"])
        text = "बाल काण्ड\n\n" + "क" * 5000 + "\n\nलङ्काकाण्ड\n\n" + big
        pages = paginate_work(text)
        self.assertEqual([label for label, _ in pages],
                         ["बाल काण्ड", "लङ्काकाण्ड १–२", "लङ्काकाण्ड ३–४", "लङ्काकाण्ड ५–६"])
        self.assertEqual("\n\n".join(content for _, content in pages[1:]).strip(), big.strip())

    def test_play_splits_at_printed_halves_without_losing_the_preface(self):
        preface = "दुई कुरा\n\n" + "लेखकको आफ्नै कुरा। " * 30
        first, second = "कृष्ण- संवाद। " * 400, "युवति- संवाद। " * 400
        text = preface + "\n\nअघिल्लो आधा\n\n" + first + "\n\nपछिल्लो आधा\n\n" + second
        pages = paginate_work(text)
        self.assertEqual([label for label, _ in pages], ['दुई कुरा', 'अघिल्लो आधा', 'पछिल्लो आधा'])
        self.assertEqual(pages[1][1], first)
        self.assertEqual(pages[2][1], second)

    def test_empty_composite_heading_redirects_to_existing_body_route(self):
        body = "इतिहासको मूल पाठ। " * 500
        text = ("खण्ड एक\n१.१ इतिहास\n\nखण्ड एक\n\n१.१ इतिहास\n\n"
                + body + "\n\nखण्ड दुई\n\n" + body)
        sections = paginate_sections(text)
        self.assertEqual([s.number for s in sections], [2, 3])
        self.assertEqual(sections[0].aliases, (1,))
        self.assertEqual(sections[0].label, "खण्ड एक")
        self.assertEqual(sections[0].content, "१.१ इतिहास\n\n" + body)

    def test_duplicate_heading_keeps_intervening_book_title(self):
        body = "कविताको मूल हरफ। " * 500
        text = "प्रथम सर्ग\n\nगङ्गा गौरी\n\nमहाकाव्य\n\nप्रथम सर्ग\n\n" + body
        sections = paginate_sections(text)
        self.assertEqual(len(sections), 1)
        self.assertEqual(sections[0].number, 2)
        self.assertEqual(sections[0].aliases, (1,))
        self.assertEqual(sections[0].content, "गङ्गा गौरी\n\nमहाकाव्य\n\n" + body)

    def test_adjacent_distinct_headings_do_not_drop_source_labels(self):
        body = "लेखकको पाठ। " * 900
        text = "प्रथम खण्ड\n\nप्रथम अध्याय\n\nप्रथम परिच्छेद\n\n" + body
        sections = paginate_sections(text)
        self.assertEqual(len(sections), 1)
        self.assertEqual(sections[0].number, 3)
        self.assertEqual(sections[0].aliases, (1, 2))
        self.assertEqual(sections[0].content, "प्रथम खण्ड\n\nप्रथम अध्याय\n\n" + body)

    def test_short_real_section_is_not_merged_by_word_count(self):
        text = "प्रथम सर्ग\n\nजीवन छोटो छ।\n\nदोस्रो सर्ग\n\n" + "लामो कविता। " * 900
        sections = paginate_sections(text)
        self.assertEqual(len(sections), 2)
        self.assertEqual(sections[0].content, "जीवन छोटो छ।")
        self.assertFalse(sections[0].aliases)

    def test_trailing_empty_heading_stays_with_previous_body(self):
        body = "कविताको मूल हरफ। " * 600
        sections = paginate_sections("प्रथम सर्ग\n\n" + body + "\n\nअन्तिम सर्ग")
        self.assertEqual(len(sections), 1)
        self.assertEqual(sections[0].number, 1)
        self.assertEqual(sections[0].aliases, (2,))
        self.assertTrue(sections[0].content.endswith("अन्तिम सर्ग"))

    def test_multiline_preface_heading_is_preserved(self):
        text = ("भूमिका\nलेखकको निवेदन\n\n" + "प्रस्तावनाको मूल पाठ। " * 50
                + "\n\nप्रथम सर्ग\n\n" + "क" * 4100
                + "\n\nद्वितीय सर्ग\n\n" + "ख" * 4100)
        pages = paginate_work(text)
        self.assertEqual(pages[0][0], "भूमिका — लेखकको निवेदन")
        self.assertIn("प्रस्तावनाको मूल पाठ।", pages[0][1])

    def test_trailing_empty_heading_chain_keeps_source_order(self):
        body = "कविताको मूल हरफ। " * 600
        ending = "अन्तिम खण्ड\n\nअन्तिम अध्याय\n\nअन्तिम परिच्छेद"
        sections = paginate_sections("प्रथम सर्ग\n\n" + body + "\n\n" + ending)
        self.assertEqual(len(sections), 1)
        self.assertEqual(sections[0].aliases, (2, 3, 4))
        self.assertEqual(sections[0].content, body + "\n\n" + ending)

    def test_short_work_remains_single_page(self):
        self.assertIsNone(paginate_work(
            "प्रथम सर्ग\n\nसानो\n\nदोस्रो सर्ग\n\nसानो"
        ))

    def test_large_headingless_work_balances_into_parts(self):
        text = "\n\n".join("क" * 5000 for _ in range(10))
        pages = paginate_work(text, balance=True)
        self.assertGreaterEqual(len(pages), 2)
        self.assertEqual(pages[0][0], "भाग १")

    def test_numbering_gap_is_not_filled(self):
        text = (
            "प्रथम सर्ग\n\n१०\n\n" + "क" * 4000
            + "\n\nदोस्रो सर्ग\n\n३३\n\n" + "ख" * 4000
        )
        pages = paginate_work(text)
        joined = "\n".join(content for _, content in pages)
        self.assertIn("१०", joined)
        self.assertIn("३३", joined)
        self.assertNotIn("\n११\n", joined)


if __name__ == "__main__":
    unittest.main()
