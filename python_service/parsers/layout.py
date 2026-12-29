"""Rebuilds rows from positioned text so table columns stay on one line."""
from typing import Iterable, List, Tuple

Word = Tuple[float, float, float, float, str]  # x0, y0, x1, y1, text


def rows_from_words(words: Iterable[Word]) -> str:
    rows: List[List[Word]] = []
    for word in sorted(words, key=lambda w: ((w[1] + w[3]) / 2, w[0])):
        middle, height = (word[1] + word[3]) / 2, max(word[3] - word[1], 1)
        if rows:
            last = rows[-1]
            row_middle = sum((w[1] + w[3]) / 2 for w in last) / len(last)
            if abs(middle - row_middle) <= height * 0.5:
                last.append(word)
                continue
        rows.append([word])

    lines = []
    for row in rows:
        row.sort(key=lambda w: w[0])
        line = row[0][4]
        for previous, word in zip(row, row[1:]):
            height = max(previous[3] - previous[1], 1)
            # A wide gap marks a new column
            line += ("    " if word[0] - previous[2] > height * 1.5 else " ") + word[4]
        lines.append(line)
    return "\n".join(lines).strip()
