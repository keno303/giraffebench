"""Offline publication checks for both GiraffeBench editions. Python 3.10+."""
from collections import Counter
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.parse import urlsplit, unquote
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parents[1]
BASE = 'https://' + (ROOT / 'CNAME').read_text().strip() + '/'
errors = set()


class Page(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.path = path
        self.links, self.ids, self.runs = [], set(), set()
        self.meta, self.languages = {}, {}
        self.feed(path.read_text())
        self.close()

    def check(self, condition, message):
        if not condition:
            errors.add(f'{self.path.relative_to(ROOT)}: {message}')

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if 'id' in a:
            self.check(a['id'] not in self.ids, 'duplicate id '+a['id'])
            self.ids.add(a['id'])
        if 'data-run' in a:
            self.runs.add(a['data-run'])
        if tag == 'meta':
            self.meta[a.get('name') or a.get('property')] = a.get('content')
        if tag == 'link' and a.get('rel') == 'canonical':
            self.meta['canonical'] = a['href']
        if tag == 'link' and a.get('hreflang'):
            self.languages[a['hreflang']] = a['href']
        if tag == 'img':
            self.check('alt' in a, 'image missing alt '+a['src'])
        for key in ('href','src','srcset'):
            if a.get(key):
                self.links.append(a[key])


locations = [e.text for e in ElementTree.parse(ROOT/'sitemap.xml').iterfind('.//{*}loc')]
pages = {}
titles = Counter()
for directory in (ROOT, ROOT/'v2'):
    catalog = json.loads((directory/'embed.json').read_text())
    local = (directory/'embed-local.js').read_text().strip()
    if json.loads(local.removeprefix('window.embedCatalog=').removesuffix(';')) != catalog:
        errors.add(f'Outdated local catalog in {directory}')
    for key in catalog:
        for path in [directory/'g'/key/'index.html', directory/'bilder'/(key+'.jpg')]:
            if not path.is_file():
                errors.add(f'Missing embed asset {path.relative_to(ROOT)}')
    for path in directory.glob('*.html'):
        page = pages[path] = Page(path)
        if path.name == 'embed.html':
            page.check(page.meta.get('robots')=='noindex','embed must be noindex')
            continue
        if directory == ROOT and path.name in ('index.html', 'de.html'):
            # Since 20 Dec 2026 these only forward to 2.0 (and old #run-/#m- links to v1).
            page.check(page.meta.get('robots')=='noindex' and 'location.replace' in path.read_text(), 'expected a forwarding page')
            continue
        text = path.read_text()
        title = re.findall('<title>(.*?)</title>', text)
        page.check(len(title)==1, 'expected a single title')
        titles.update(title)
        for block in re.findall('<script type="application/ld\\+json">(.*?)</script>', text, re.S):
            json.loads(block)
        url = BASE + str(path.relative_to(ROOT)).removesuffix('index.html')
        page.check(locations.count(url)==1 and page.meta.get('canonical')==url, 'canonical/sitemap mismatch')
        page.check(page.meta.get('description') and page.meta.get('og:image'), 'missing metadata')
        page.check(page.meta.get('og:url')==url, 'og:url missing or incorrect')
        page.links.append(page.meta.get('og:image',''))
        page.check(set(page.languages)=={'de','en','x-default'} and page.languages['en']==page.languages['x-default'], 'incorrect language links')
        page.check(page.runs <= catalog.keys(), 'embed missing from catalog')
        if directory != ROOT:
            page.check(not re.search('Prüfliste|checklist|giraffen-duell[.]ct3003', text, re.I), 'obsolete UI or Classic service')
        if path.name in ('de.html','index.html','v1.html','v1-de.html'):
            page.check(len(page.runs)==text.count('data-ok="1"'), 'missing embed button')
            print(path.relative_to(ROOT), text.count('class="card"'), 'cards,',text.count('class="run"'),'runs,',len(page.runs),'playable')

for path, page in pages.items():
    for href in page.links + list(page.languages.values()):
        ref = urlsplit(href)
        if (ref.scheme or ref.netloc) and not href.startswith(BASE):
            continue
        target = ((ROOT if ref.path.startswith('/') else path.parent)/unquote(ref.path.lstrip('/'))).resolve() if ref.path else path
        if target.is_dir():
            target /= 'index.html'
        page.check(target.is_file(), 'missing '+href)
        if href in page.languages.values():
            page.check(target in pages and pages[target].languages==page.languages, 'nonreciprocal '+href)
        if ref.fragment and target in pages and '=' not in ref.fragment:
            page.check(unquote(ref.fragment) in pages[target].ids, 'missing anchor '+href)
if len(locations)!=len(pages)-4 or any(count!=1 for count in titles.values()):
    errors.add('Unexpected sitemap size or duplicate titles')
if errors:
    raise SystemExit('\n'.join(sorted(errors)))
print('OK:',len(locations),'canonical pages, both embed catalogs and internal links')
