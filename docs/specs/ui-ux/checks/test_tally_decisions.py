"""Tests for the #439 page checker.
Run: python3 -m unittest discover -s docs/specs/ui-ux/checks
"""

import unittest

from tally_decisions import committee_seats


class CommitteeSeats(unittest.TestCase):
    def test_reads_seats_in_all_six_languages(self):
        for sentence in (
            "5 of 7 members Yes · 2 No · threshold 67%",
            "5 von 7 Mitgliedern Ja · 2 Nein · Schwelle 67 %",
            "Wajumbe 5 kati ya 7 Ndiyo · 2 Hapana · kiwango 67%",
            "5 trên 7 thành viên Thuận · 2 Chống · ngưỡng 67%",
            "委員7名中5名が賛成 · 反対2名 · しきい値 67%",
            "7 名委员中 5 名赞成 · 2 名反对 · 门槛 67%",
        ):
            with self.subTest(sentence=sentence):
                self.assertEqual(committee_seats(sentence), (5, 2))

    def test_abstention_is_excluded_from_the_bar_but_counts_as_a_seat(self):
        sentence = "5 of 7 members Yes · 1 No · 1 abstained · threshold 66.67%"
        self.assertEqual(committee_seats(sentence), (5, 1))

    def test_rejects_seats_that_do_not_add_up(self):
        for sentence in (
            "5 of 7 members Yes · 1 No · threshold 67%",
            "5 von 7 Mitgliedern Ja · 1 Nein · Schwelle 67 %",
            "7 名委员中 5 名赞成 · 1 名反对 · 门槛 67%",
        ):
            with self.subTest(sentence=sentence), self.assertRaises(AssertionError):
                committee_seats(sentence)

    def test_other_sentences_are_not_committee_rows(self):
        self.assertIsNone(committee_seats("58.4% Yes · 41.6% No · threshold 67%"))
        self.assertIsNone(committee_seats("Tally unavailable · threshold 67%"))


if __name__ == "__main__":
    unittest.main()
