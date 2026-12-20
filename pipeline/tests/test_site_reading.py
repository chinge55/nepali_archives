import html
import re
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace


PIPELINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PIPELINE))

from sitegen.citation import citation, inverted_author
from sitegen.pages.reading import reading_tools


def metadata(**changes):
    return {
        "title": "यात्री",
        "author": {"name": "लक्ष्मीप्रसाद देवकोटा"},
        "genre": ["kavita"],
        "source": {"name": "परीक्षण स्रोत"},
        **changes,
    }


ROUTE = "authors/devkota/yatri/"
URL = "https://www.nepaliarchives.org/" + ROUTE


class CitationTests(unittest.TestCase):
    def test_short_work_is_quoted_with_available_metadata(self):
        self.assertEqual(
            citation(metadata(first_published={"bs": 2010, "ad": None}), ROUTE),
            f"देवकोटा, लक्ष्मीप्रसाद. “यात्री.” वि.सं. २०१०. नेपाली अभिलेख, {URL}. स्रोत: परीक्षण स्रोत.",
        )

    def test_missing_year_and_source_are_omitted(self):
        self.assertEqual(
            citation(metadata(source={"name": None}, first_published=None), ROUTE),
            f"देवकोटा, लक्ष्मीप्रसाद. “यात्री.” नेपाली अभिलेख, {URL}.",
        )

    def test_books_stand_unquoted_and_sections_are_quoted_within_them(self):
        book = metadata(title="प्रमिथस", genre=["mahakavya"])
        self.assertIn("लक्ष्मीप्रसाद. प्रमिथस. नेपाली अभिलेख", citation(book, ROUTE))
        self.assertIn(f"“प्रथम सर्ग.” प्रमिथस. नेपाली अभिलेख, {URL}1/.",
                      citation(book, ROUTE + "1/", "प्रथम सर्ग"))

    def test_existing_punctuation_and_single_names_are_kept(self):
        self.assertIn("“को हो?” ", citation(metadata(title="को हो?"), ROUTE))
        self.assertEqual(inverted_author("पारिजात"), "पारिजात")


class ToolbarTests(unittest.TestCase):
    def test_metadata_is_escaped_and_settings_need_literary_text(self):
        meta = metadata(title='क "ख" <ग>')
        rendered = reading_tools(meta, ROUTE, "../../../", text=False)
        self.assertIn('data-title="क &quot;ख&quot; &lt;ग&gt;"', rendered)
        self.assertNotIn('data-tool="settings"', rendered)
        self.assertIn('data-tool="settings"', reading_tools(meta, ROUTE, "../../../"))

    def test_sections_save_the_work_but_cite_the_section(self):
        section = SimpleNamespace(number=2, label="दोस्रो सर्ग")
        rendered = reading_tools(metadata(), ROUTE, "../../../../", section=section)
        self.assertIn(f'data-path="{ROUTE}"', rendered)
        cited = html.unescape(re.search('data-citation="([^"]*)"', rendered)[1])
        self.assertIn("“दोस्रो सर्ग.” यात्री.", cited)
        self.assertIn(URL + "2/.", cited)


if __name__ == "__main__":
    unittest.main()
