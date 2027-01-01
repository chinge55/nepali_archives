"""The shared list of works: divided into books, and with the tools its length calls for."""

import sys
import unittest
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "pipeline"))
from sitegen.listing import MANY_WORKS, book_lists, books, group, listing, reading_time


def work(identifier, *collections, **meta):
    return ({"id": identifier, "path": identifier, "collection": list(collections)},
            {"title": identifier, "title_roman": identifier, "genre": ["kavita"], **meta})


def ids(items):
    return [item[0]["id"] for item in items]


class ListingTests(unittest.TestCase):
    def test_a_work_printed_twice_is_listed_once_in_the_smaller_book(self):
        items = [work(f"a{n}", "Collected") for n in range(5)]
        items += [work(f"b{n}", "Own volume", "Collected") for n in range(3)]
        shelves, rest = books(items)
        self.assertEqual([(name, ids(held)) for name, held in shelves],
                         [("Collected", ["a0", "a1", "a2", "a3", "a4"]), ("Own volume", ["b0", "b1", "b2"])])
        self.assertEqual(rest, [])

    def test_small_books_and_works_outside_any_book_come_last_by_title(self):
        items = [work(f"a{n}", "Book") for n in range(3)] + [work("z", "Tiny"), work("y"), work("x", "Tiny")]
        shelves, rest = books(items)
        self.assertEqual([name for name, _ in shelves], ["Book"])
        self.assertEqual(ids(rest), ["x", "y", "z"])

    def test_no_work_is_lost_or_repeated(self):
        items = [work(f"w{n}", *[f"B{m}" for m in range(4) if (n + m) % 3 == 0]) for n in range(40)]
        shelves, rest = books(items)
        listed = [identifier for _, held in shelves for identifier in ids(held)] + ids(rest)
        self.assertEqual(sorted(listed), sorted(ids(items)))

    def test_reading_time_is_in_nepali_and_never_zero(self):
        self.assertEqual([reading_time(n) for n in (0, 34, 89, 90, 300)],
                         ["१ मिनेट", "३४ मिनेट", "८९ मिनेट", "२ घण्टा", "५ घण्टा"])

    def test_a_companion_stands_under_its_host_and_is_counted(self):
        catalogue = SimpleNamespace(collection_slugs={}, extras={name: {"min": 3, "pdf": False} for name in ("host", "english")})
        items = [work("host", genre=["mahakavya"]),
                 work("english", genre=["mahakavya"], companion_of="host", language="en")]
        body, _ = book_lists(catalogue, "mahakavya", items, lambda w: f'{w["id"]}/')
        html = group("mahakavya", "महाकाव्य", len(items), body)
        self.assertIn('<h2>महाकाव्य <span class="count">२</span></h2>', html)
        self.assertEqual(html.count("<li>"), 1)
        self.assertIn('href="english/"', html)

    def test_every_genre_is_listed_in_the_same_way(self):
        catalogue = SimpleNamespace(collection_slugs={}, extras={"w": {"min": 3, "pdf": False}})
        work, meta = {"id": "w", "path": "w"}, {"title": "क", "summary": "परिचय"}
        lists = {book_lists(catalogue, genre, [(work, meta)], lambda w: "w/")[0]
                 for genre in ("katha", "nibandha", "mahakavya", "kavita", "git")}
        self.assertEqual(len(lists), 1)
        self.assertNotIn("परिचय", lists.pop())

    def test_only_a_long_list_gets_a_search_field_an_index_and_the_script(self):
        entries = [("a", "क", 11), ("b", "ख", 10)]
        for count, tools in ((MANY_WORKS, False), (MANY_WORKS + 1, True)):
            html = listing("", count, entries=entries, search_label="खोज", scope="data-scope-genre=x", script="<script>")
            with self.subTest(count):
                for part in ('id="q"', 'id="ft"', 'class="section-index"', "<script>"):
                    self.assertEqual(part in html, tools, part)


if __name__ == "__main__":
    unittest.main()
