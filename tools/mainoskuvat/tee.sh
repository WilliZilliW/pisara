#!/bin/sh
# Builds the ad images into kauppa/mainoskampanja/kuvat-v2/fi and /en (20 each) with the game's own renderer.
# Needs www/ (sh tools/sovellus.sh), Playwright and Python's PIL. Scenes are in kohtaukset.json.
set -e
cd "$(dirname "$0")/../.."
T=$(mktemp -d)
node tools/mainoskuvat/ruutu.mjs "$T" tools/mainoskuvat/kohtaukset.json
python3 tools/mainoskuvat/leikkaa.py "$T"/lehti-*[a-z].png
mkdir -p "$T/ulos"
node tools/mainoskuvat/koosta.mjs "$T" "$T/ulos"
python3 - "$T/ulos" kauppa/mainoskampanja/kuvat-v2 <<'PY'
import sys, os, glob
from PIL import Image
src, dst = sys.argv[1], sys.argv[2]
SIZE = {'korkea': '1080x1920', 'pysty': '1200x1500', 'nelio': '1200x1200', 'vaaka': '1200x628'}
for lang in ['fi', 'en']:
    os.makedirs(f'{dst}/{lang}', exist_ok=True)
    for old in glob.glob(f'{dst}/{lang}/*.jpg'): os.remove(old)   # the set is made whole each time
for f in sorted(glob.glob(f'{src}/*.png')):
    name, fmt = os.path.basename(f)[:-4].rsplit('-', 1)
    im = Image.open(f).convert('RGB')
    for lang in ['fi', 'en']:
        # the phone images show the game's top bar, so each language has its own; the leaves have no text
        if name.endswith('-fi') or name.endswith('-en'):
            if not name.endswith('-' + lang): continue
            base = name[:-3]
        else: base = name
        im.save(f'{dst}/{lang}/{base}-{SIZE[fmt]}.jpg', quality=90, optimize=True)
for lang in ['fi', 'en']: print(lang, len(os.listdir(f'{dst}/{lang}')))
PY
rm -rf "$T"
