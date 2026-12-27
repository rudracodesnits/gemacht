from collections import Counter, defaultdict
from itertools import groupby, islice

from .features import extract


def identify(cat, x, tolerance=1, min_votes=10, debug=None):
    c = cat.c
    if not cat.stats()["tracks"]:
        return "empty_catalog", []
    points, pairs = extract(x, c)
    query = defaultdict(set)
    for k, t, _ in pairs:
        query[k].add(t)
    if debug is not None:
        debug.update(points=points, pairs=pairs)
    if len(query) < min_votes:
        return "insufficient_audio", []
    votes = defaultdict(list)
    total = 0
    for k, rows in groupby(cat.lookup(query), lambda row: row[0]):
        hits = list(islice(rows, 25))
        if len(hits) > 24 or len(query[k]) > 4:
            continue
        for _, track, ref in hits:
            for t in query[k]:
                votes[track].append((ref - t, t, k))
                total += 1
                if total > 100000:
                    return "ambiguous", []
    ranked = []
    for track, items in votes.items():
        histogram = Counter(d for d, t, k in items)
        center = max(histogram, key=histogram.get)
        aligned = {(t, k) for d, t, k in items if abs(d - center) <= tolerance}
        anchors = {t for t, k in aligned}
        coverage = (max(anchors) - min(anchors)) * c.hop / len(x)
        unique = len({k for t, k in aligned})
        concentration = len(aligned) / len(items)
        score = (
            unique
            * min(1, len(anchors) / 6)
            * min(1, coverage * 2)
            * concentration**0.5
        )
        ranked.append(
            {
                "id": track,
                "score": round(score, 3),
                "alignedMatches": len(aligned),
                "unique": unique,
                "anchors": len(anchors),
                "coverage": coverage,
                "concentration": concentration,
                "offsetSeconds": max(0, center * c.hop / c.rate),
            }
        )
        if debug is not None:
            debug.setdefault("histograms", {})[track] = histogram
    ranked.sort(key=lambda v: -v["score"])
    if not ranked:
        return "no_match", []
    a = ranked[0]
    if (
        a["unique"] < min_votes
        or a["anchors"] < 5
        or a["coverage"] < 0.32
        or a["score"] < 6
        or a["concentration"] < 0.12
    ):
        return "weak", ranked
    if len(ranked) > 1 and a["score"] < 1.6 * ranked[1]["score"]:
        return "ambiguous", ranked
    return "success", ranked
