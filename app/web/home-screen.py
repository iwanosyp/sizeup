# The home screen (S28): the web app manifest, icons and the iPhone's meta tags, added to the
# built index.html by build.sh. On the home screen Safari keeps the maps; in a tab it can clear
# them after about 7 days unused. python3 web/home-screen.py OUT
import json, sys
from PIL import Image
out = sys.argv[1]
icon = Image.open('assets/icon.png').convert('RGB')  # no see-through corners: iOS fills them black
for n in (180, 192, 512):
    icon.resize((n, n), Image.LANCZOS).save(f'{out}/icon-{n}.png', optimize=True)
json.dump({
    'name': 'Sizeup', 'short_name': 'Sizeup', 'lang': 'en-AU',
    'description': 'Directions, wind and water for the job, on one screen.',
    'start_url': '/', 'scope': '/', 'display': 'standalone', 'orientation': 'portrait',
    'background_color': '#070707', 'theme_color': '#070707',
    'icons': [{'src': '/icon-192.png', 'sizes': '192x192', 'type': 'image/png'},
              {'src': '/icon-512.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'any'}],
}, open(f'{out}/manifest.webmanifest', 'w'), indent=1)
p = f'{out}/index.html'; s = open(p).read()
s = s.replace('<html lang="en">', '<html lang="en-AU">')
s = s.replace('content="width=device-width, initial-scale=1, shrink-to-fit=no"', 'content="width=device-width, initial-scale=1, viewport-fit=cover"')
s = s.replace('<meta httpEquiv="X-UA-Compatible" content="IE=edge" />\n', '')
tags = '''    <link rel="manifest" href="/manifest.webmanifest" />
    <link rel="apple-touch-icon" href="/icon-180.png" />
    <link rel="icon" href="/icon-192.png" />
    <meta name="theme-color" content="#070707" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black" />
    <meta name="apple-mobile-web-app-title" content="Sizeup" />
    <meta name="format-detection" content="telephone=no" />
'''
# The two body fonts start with the app's own file, not after it has run (speed plan step 8, P15).
import glob, os
for f in ('400Regular/AtkinsonHyperlegible_400Regular', '700Bold/AtkinsonHyperlegible_700Bold'):
    [hit] = glob.glob(f'{out}/assets/node_modules/@expo-google-fonts/atkinson-hyperlegible/{f}.*.ttf')
    tags += f'    <link rel="preload" href="{hit[len(out):]}" as="font" type="font/ttf" crossorigin />\n'
assert '<title>Sizeup</title>' in s
s = s.replace('<title>Sizeup</title>', '<title>Sizeup</title>\n' + tags, 1)
s = s.replace('html,\n      body {\n        height: 100%;', 'html,\n      body {\n        height: 100%;\n        background: #070707;')
open(p, 'w').write(s)
