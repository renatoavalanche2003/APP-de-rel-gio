#!/usr/bin/env python3
"""Constância — monta as três versões a partir de src/.

  python3 build.py                 → dist/constancia.html (página do artefato no Claude)
                                      dist/Constancia-offline.html (arquivo único, abre no Chrome sem internet)
                                      ../../constancia/ (app instalável servido pelo GitHub Pages, com o Maré em sono/)
  python3 build.py --seed X.json   → embute dados iniciais na versão offline ({"docs": {"plan": ..., "subs": ...}})
  python3 build.py --zip           → também gera dist/Constancia-app.zip (para hospedar em outro lugar)

Bibliotecas e fontes ficam em libs/ (pdf.js 3.11.174, mammoth 1.6.0, Atkinson Hyperlegible, Barlow Condensed).
"""
import base64, glob, json, os, re, shutil, sys, time, zipfile

ROOT = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(ROOT, '..', '..'))
SRC, LIBS, DIST = os.path.join(ROOT, 'src'), os.path.join(ROOT, 'libs'), os.path.join(ROOT, 'dist')
PWA = os.path.join(REPO, 'constancia')
args = sys.argv[1:]
seed = None
if '--seed' in args:
    seed = json.load(open(args[args.index('--seed') + 1], encoding='utf8'))
os.makedirs(DIST, exist_ok=True)
rd = lambda p: open(p, encoding='utf8').read()
wr = lambda p, s: open(p, 'w', encoding='utf8').write(s)

# 1) página do artefato
mods = sorted(glob.glob(os.path.join(SRC, 'mods', '*.js')))
js = rd(os.path.join(SRC, 'app.js')) + ''.join('\n/* ===== ' + os.path.basename(m) + ' ===== */\n' + rd(m) for m in mods) + '\nboot();\n'
page = rd(os.path.join(SRC, 'head.html')) + '<style>\n' + rd(os.path.join(SRC, 'style.css')) + '</style>\n\n' + rd(os.path.join(SRC, 'body.html')) + '\n<script>\n"use strict";\n' + js.replace('"use strict";\n', '', 1) + '</script>\n'
wr(os.path.join(DIST, 'constancia.html'), page)

# 2) arquivo único offline
css = rd(os.path.join(LIBS, 'fonts.css'))
faces = []
for block in re.findall(r'@font-face\s*\{[^}]*\}', css):
    if 'U+0000-00FF' not in block or 'italic' in block: continue
    fn = os.path.join(LIBS, re.search(r'url\((https://[^)]+)\)', block).group(1).rsplit('/', 1)[1])
    b64 = base64.b64encode(open(fn, 'rb').read()).decode()
    fam = re.search(r"font-family:\s*'([^']+)'", block).group(1); w = re.search(r'font-weight:\s*(\d+)', block).group(1)
    faces.append(f"@font-face{{font-family:'{fam}';font-style:normal;font-weight:{w};font-display:swap;src:url(data:font/woff2;base64,{b64}) format('woff2');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}}")
title = re.search(r'<title>.*?</title>', page).group(0)
i, j = page.index('<style>'), page.index('</style>') + 8
style, body = page[i + 7:j - 8], page[j:]
reset = ":root{color-scheme:light;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}body{margin:0;font-size:14px}img{max-width:100%}[hidden]{display:none!important}"
loader_old = 'function loadScript(src) { return loaded[src] ||='
assert loader_old in body
body = body.replace(loader_old, '''const LIB_KEY = { [PDFJS]: "pdf", [PDFJS_W]: "worker", [MAMMOTH]: "mammoth" };
function libUrl(src) { const id = "lib-" + LIB_KEY[src]; const el = document.getElementById(id); if (!el) return src; if (!el._url) { const bin = atob(el.textContent.trim()), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); el._url = URL.createObjectURL(new Blob([u8], { type: "text/javascript" })); el.textContent = ""; } return el._url; }
function loadScript(src) { src = libUrl(src); return loaded[src] ||=''', 1)
body = body.replace('lib.GlobalWorkerOptions.workerSrc = PDFJS_W;', 'lib.GlobalWorkerOptions.workerSrc = libUrl(PDFJS_W);', 1)
def html_doc(style_extra, body_, head_extra='', libtags=''):
    out = f'''<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#EDF0F3">
{head_extra}{title}
<style>{reset}
{style_extra}
{style}</style>
</head>
<body>
{body_.strip()}
{libtags}</body>
</html>
'''
    out = re.sub(r'<link rel="(?:preconnect|stylesheet)"[^>]*>\n?', '', out)
    return out.replace('<meta name="claude:viewport-fit-sides" content="cover">\n', '')
flag = 'const OFFLINE = false, SEED = null;'
assert flag in body
off_body = body.replace(flag, 'const OFFLINE = true, SEED = ' + (json.dumps(seed, ensure_ascii=False) if seed else 'null') + ';', 1)
libs = {k: base64.b64encode(open(os.path.join(LIBS, f), 'rb').read()).decode() for k, f in (('pdf', 'pdf.min.js'), ('worker', 'pdf.worker.min.js'), ('mammoth', 'mammoth.browser.min.js'))}
libtags = ''.join(f'<script type="application/octet-stream" id="lib-{k}">{v}</script>\n' for k, v in libs.items())
wr(os.path.join(DIST, 'Constancia-offline.html'), html_doc('\n'.join(faces), off_body, libtags=libtags))

# 3) app instalável (PWA) com o Maré em sono/
pwa_body = body.replace(flag, 'const OFFLINE = true, SEED = null;', 1)
for name, f in (('PDFJS', 'pdf.min.js'), ('PDFJS_W', 'pdf.worker.min.js'), ('MAMMOTH', 'mammoth.browser.min.js')):
    pwa_body, n = re.subn(r'const %s = "[^"]+";' % name, f'const {name} = "libs/{f}";', pwa_body, count=1); assert n == 1
assert '<script>\n"use strict";' in pwa_body
pwa_body = pwa_body.replace('<script>\n"use strict";', '<script>window.CONSTANCIA_MARE_URL = "sono/";</script>\n<script>\n"use strict";', 1)
pwa_body += '''<script>
if ("serviceWorker" in navigator && /^https?:/.test(location.protocol)) navigator.serviceWorker.register("sw.js").catch(() => {});
</script>'''
head_extra = '''<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="apple-mobile-web-app-title" content="Constância">
<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
<link rel="icon" href="icons/icon-192.png">
'''
shutil.rmtree(PWA, ignore_errors=True)
for d in ('libs', 'icons', 'sono'): os.makedirs(os.path.join(PWA, d))
wr(os.path.join(PWA, 'index.html'), html_doc('\n'.join(faces), pwa_body, head_extra=head_extra))
for f in ('pdf.min.js', 'pdf.worker.min.js', 'mammoth.browser.min.js'): shutil.copy(os.path.join(LIBS, f), os.path.join(PWA, 'libs', f))
m = rd(os.path.join(REPO, 'index.html'))  # o Maré, como está publicado na raiz do repositório
m = re.sub(r'<link rel="manifest"[^>]*>\n?', '', m)
m = re.sub(r"if \('serviceWorker' in navigator[^\n]*\n", '', m); assert 'serviceWorker.register' not in m
m = m.replace('<body>', '<body>\n<a href="../" style="position:absolute;top:calc(env(safe-area-inset-top,0px) + 12px);right:14px;z-index:5;color:#e9ecfa;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.18);border-radius:999px;padding:6px 12px;font:600 13px system-ui,sans-serif;text-decoration:none">‹ Constância</a>', 1)
if 'constanciaSync' not in m:
    k = m.rfind('\n})();\n</script>'); assert k > 0
    m = m[:k] + rd(os.path.join(ROOT, 'mare_hook.js')) + m[k:]
wr(os.path.join(PWA, 'sono', 'index.html'), m)
from PIL import Image, ImageDraw
def icon(n):
    im = Image.new('RGB', (n, n), '#1E5BB8'); d = ImageDraw.Draw(im); k = n / 512
    d.rounded_rectangle([60 * k, 246 * k, 452 * k, 266 * k], radius=10 * k, fill='#EDF0F3')
    for x, h, c in ((104, 200, '#FFFFFF'), (140, 160, '#E3ECF8'), (176, 120, '#C2322B')):
        for xx in (x, 512 - x - 28): d.rounded_rectangle([xx * k, (256 - h / 2) * k, (xx + 28) * k, (256 + h / 2) * k], radius=8 * k, fill=c)
    return im
for n, name in ((192, 'icon-192.png'), (512, 'icon-512.png'), (180, 'apple-touch-icon.png')): icon(n).save(os.path.join(PWA, 'icons', name))
json.dump({"name": "Constância", "short_name": "Constância", "description": "Metas, foco, treino e cardio, dieta, sono, agenda e notas num app só.", "start_url": "./", "scope": "./", "display": "standalone", "background_color": "#EDF0F3", "theme_color": "#EDF0F3", "lang": "pt-BR",
           "icons": [{"src": "icons/icon-192.png", "sizes": "192x192", "type": "image/png"}, {"src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any maskable"}],
           "shortcuts": [{"name": "Planejar amanhã", "url": "./#amanha"}, {"name": "Agenda", "url": "./#agenda"}, {"name": "Notas", "url": "./#notas"}, {"name": "Treino", "url": "./#treino"}, {"name": "Foco", "url": "./#foco"}]},
          open(os.path.join(PWA, 'manifest.webmanifest'), 'w', encoding='utf8'), ensure_ascii=False, indent=1)
wr(os.path.join(PWA, 'sw.js'), '''const CACHE = "constancia-''' + time.strftime('%Y%m%d%H%M%S') + r'''";
const FILES = ["./", "index.html", "sono/", "sono/index.html", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png", "libs/pdf.min.js", "libs/pdf.worker.min.js", "libs/mammoth.browser.min.js"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  const path = new URL(e.request.url).pathname, page = e.request.mode === "navigate" || /\/(index\.html)?$/.test(path);
  if (page) { // página: tenta a versão nova primeiro; sem internet usa a guardada
    e.respondWith(fetch(e.request).then(res => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return res; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then(hit => hit || caches.match(/\/sono\/?(index\.html)?$/.test(path) ? "sono/index.html" : "index.html"))));
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(res => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return res; })));
});
''')
if '--zip' in args:
    z = os.path.join(DIST, 'Constancia-app.zip')
    with zipfile.ZipFile(z, 'w', zipfile.ZIP_DEFLATED) as zf:
        for base, _, files in os.walk(PWA):
            for f in files: zf.write(os.path.join(base, f), os.path.relpath(os.path.join(base, f), PWA))
print('ok:', 'dist/constancia.html', len(page) // 1024, 'KB · offline', os.path.getsize(os.path.join(DIST, 'Constancia-offline.html')) // 1024, 'KB · PWA em', os.path.relpath(PWA, REPO))
