"""Put the current ranking on the 2.0 cards without a full build (which needs the private batch).

Runs once a day in .github/workflows/ranking.yml. Changes only ranks, points, sort values and the date in the methodology.
"""
import json
import re
import sys

import build_v2 as build


def cards(text, ranks, de):
    def run(match):
        key, attributes, still = match.groups()
        score = ranks['rows'].get(key) if 'data-ok="1"' in attributes else None
        attributes, found = re.subn(r'data-score="[^"]*"', f'data-score="{score["elo"] if score else ""}"', attributes)
        if found != 1:
            raise ValueError(f'No sort value: {key}')
        tag = build.rank_tag(score, ranks['date'], de) if score else ''
        return f'<div class="run" id="run-{key}"{attributes}>{still}<p class="tags">{tag}'
    # Opening tag, still, row of tags with the old rank (if any). Never reaches into the next run.
    return re.subn(r'<div class="run" id="run-([^"]+)"([^>]*)>((?:(?!<div class="run").)*?)<p class="tags">(?:<a class="tag rk".*?</a>)?',
                   run, text, flags=re.S)


def main():
    old = build.ranking()
    if '--offline' not in sys.argv:
        build.fetch_ranking()
    new = build.ranking()
    if new['votes'] < old['votes'] or len(new['rows']) < 0.9 * len(old['rows']):
        raise SystemExit('Ranking looks incomplete, nothing changed')
    for lang, (home, _, method, _) in build.PAGES.items():
        de = lang == 'de'
        page = build.OUT/home
        text, count = cards(page.read_text(), new, de)
        if count != text.count('<div class="run" '):
            raise SystemExit(f'{home}: only {count} runs matched')
        page.write_text(text)
        page = build.OUT/method
        text = page.read_text()
        phrase = 'Stand vom {}' if de else 'ranking as of {}'
        before = phrase.format(build.long_date(old['date'], de))
        if text.count(before) != 1:
            raise SystemExit(f'{method}: date not found')
        page.write_text(text.replace(before, phrase.format(build.long_date(new['date'], de))))
    print(f"{new['date']}: {new['votes']} duels, {len(new['rows'])} runs")


if __name__ == '__main__':
    main()
