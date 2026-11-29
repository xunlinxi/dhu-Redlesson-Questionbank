"""Sync shared web assets into the static site, preserving its storage adapter and data.
Run with --check in CI to detect drift without writing files.
"""
import argparse
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'frontend'
STATIC_SITE = ROOT / 'static-site'
STATIC_SCRIPTS = '''    <script src="js/lib/mammoth.browser.min.js"></script>
    <script src="js/modules/parser.js"></script>
    <script src="js/storage.js"></script>
    <script src="js/questions.js"></script>
    <script src="js/rankings.js"></script>
    <script src="js/wrongbook.js"></script>
    <script src="js/progress.js"></script>
    <script src="js/static-adapter.js"></script>'''


def outputs():
    for folder in ['css', 'img', 'vendor', 'js']:
        for source in (SOURCE / folder).rglob('*'):
            relative = source.relative_to(SOURCE)
            if source.is_file() and relative.as_posix() not in {'js/modules/storage.js', 'js/lib/dexie.min.js'}:
                yield STATIC_SITE / relative, source.read_bytes()

    html = (SOURCE / 'index.html').read_text(encoding='utf-8')
    start = html.index('    <script src="js/lib/mammoth')
    end = html.index('    <script src="js/app.js">', start)
    yield STATIC_SITE / 'index.html', (html[:start] + STATIC_SCRIPTS + '\n' + html[end:]).encode('utf-8')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    drift = []
    for target, content in outputs():
        if not target.exists() or target.read_bytes() != content:
            drift.append(str(target.relative_to(ROOT)))
            if not args.check:
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(content)
    if args.check and drift:
        raise SystemExit('Out of sync:\n' + '\n'.join(drift))
    print(f'{len(drift)} files ' + ('out of sync' if args.check else 'synchronized'))

if __name__ == '__main__':
    main()
