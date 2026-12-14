"""Append ?v=<content hash> to local CSS and JS references so browsers never pair new pages with cached old assets.

Runs over the top-level and v2 pages only. The model pages in g/ and v2/g/ stay untouched.
"""
import hashlib
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REF = re.compile(r'''((?:href|src)=")([^":?#]+\.(?:css|js))(?:\?v=[0-9a-f]+)?(")''')


def version(page: Path):
    def stamp(m):
        target = (page.parent / m.group(2)).resolve()
        if not target.is_file():
            return m.group(0)
        digest = hashlib.sha256(target.read_bytes()).hexdigest()[:10]
        return f'{m.group(1)}{m.group(2)}?v={digest}{m.group(3)}'
    text = page.read_text()
    new = REF.sub(stamp, text)
    if new != text:
        page.write_text(new)
        return True
    return False


def main():
    pages = sorted(ROOT.glob('*.html')) + sorted((ROOT / 'v2').glob('*.html'))
    changed = [p.relative_to(ROOT) for p in pages if version(p)]
    print(f'asset versions: {len(changed)} of {len(pages)} pages updated')


if __name__ == '__main__':
    main()
