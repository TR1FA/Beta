"""Beta — ikonice aplikacije: vektorski crtež (SVG) → PNG u svim veličinama, preko Edge pregledača (Playwright).

  py tools/make_icons.py            → icons/*.png + icons/icon.svg
  py tools/make_icons.py --preview  → samo pregled varijanti (scratch)
"""
import pathlib, sys
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding='utf-8')
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'icons'
FONT = "'Segoe UI Variable Display','Segoe UI',Arial,sans-serif"


def art(ring=True, scale=1.0, rounded=True, bg=True, px=512):
    """Ikonica 512×512. scale<1 za „maskable" (sigurna zona), rounded=False za iOS (sam zaobli)."""
    rx = 116 if rounded else 0
    import math
    r = 192
    circ = 2 * math.pi * r
    arc = circ * 0.70
    ang = math.radians(-90 + 360 * 0.70)
    ex, ey = 256 + r * math.cos(ang), 262 + r * math.sin(ang)
    ring_svg = f'''
      <circle cx="256" cy="262" r="{r}" fill="none" stroke="#ffffff" stroke-opacity=".13" stroke-width="16"/>
      <circle cx="256" cy="262" r="{r}" fill="none" stroke="url(#arc)" stroke-width="16" stroke-linecap="round"
              stroke-dasharray="{arc:.1f} {circ:.1f}" transform="rotate(-90 256 262)"/>
      <circle cx="{ex:.1f}" cy="{ey:.1f}" r="15" fill="#ffffff"/>
      <circle cx="{ex:.1f}" cy="{ey:.1f}" r="7" fill="#22d3ee"/>''' if ring else ''
    background = f'''<rect width="512" height="512" rx="{rx}" fill="url(#bg)"/>
      <rect width="512" height="512" rx="{rx}" fill="url(#glow)"/>
      <path d="M0 360 C 120 320 200 420 320 380 S 470 330 512 350 L512 512 L0 512 Z" fill="#ffffff" opacity=".05"/>''' if bg else ''
    t = f'translate(256 256) scale({scale}) translate(-256 -256)'
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="{px}" height="{px}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0a1a44"/><stop offset=".52" stop-color="#1546c8"/><stop offset="1" stop-color="#13b6e8"/>
    </linearGradient>
    <radialGradient id="glow" cx=".25" cy=".16" r=".8">
      <stop offset="0" stop-color="#ffffff" stop-opacity=".30"/><stop offset=".55" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="arc" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#67e8f9"/><stop offset="1" stop-color="#ffffff"/>
    </linearGradient>
    <linearGradient id="drop" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d6e6ff"/>
    </linearGradient>
    <linearGradient id="beta" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1546c8"/><stop offset="1" stop-color="#0b2a7a"/>
    </linearGradient>
    <filter id="sh" x="-40%" y="-40%" width="180%" height="180%">
      <feDropShadow dx="0" dy="16" stdDeviation="18" flood-color="#04103a" flood-opacity=".5"/>
    </filter>
  </defs>
  {background}
  <g transform="{t}">
    {ring_svg}
    <path filter="url(#sh)" fill="url(#drop)" d="M256 112 C 256 112 368 232 368 306 A 112 112 0 0 1 144 306 C 144 232 256 112 256 112 Z"/>
    <text x="258" y="372" text-anchor="middle" font-family="{FONT}" font-weight="700" font-size="176" fill="url(#beta)">β</text>
  </g>
</svg>'''


def badge(px=96):
    """Mala jednobojna ikonica za traku obaveštenja (Android): bela kap sa izrezanim β."""
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="{px}" height="{px}">
  <defs><mask id="m"><rect width="96" height="96" fill="#fff"/>
    <text x="48" y="74" text-anchor="middle" font-family="{FONT}" font-weight="800" font-size="44" fill="#000">β</text></mask></defs>
  <path mask="url(#m)" fill="#fff" d="M48 6 C 48 6 78 38 78 58 A 30 30 0 0 1 18 58 C 18 38 48 6 48 6 Z"/>
</svg>'''


def render(page, svg, size, path, transparent=True):
    page.set_viewport_size({'width': size, 'height': size})
    page.set_content(f'<html><body style="margin:0;background:transparent"><div style="width:{size}px;height:{size}px">{svg}</div></body></html>')
    page.wait_for_timeout(150)
    page.screenshot(path=str(path), omit_background=transparent, clip={'x': 0, 'y': 0, 'width': size, 'height': size})


def main():
    preview = '--preview' in sys.argv
    with sync_playwright() as p:
        b = p.chromium.launch(channel='msedge', headless=True)
        page = b.new_page(device_scale_factor=1)
        if preview:
            out = pathlib.Path(sys.argv[sys.argv.index('--preview') + 1])
            out.mkdir(parents=True, exist_ok=True)
            row = ''.join(f'<div style="text-align:center;font:14px Segoe UI">{n}<br>{art(ring=r, px=256)}<br>{art(ring=r, px=64)} {art(ring=r, px=40)}</div>'
                          for n, r in (('A — sa prstenom', True), ('B — bez prstena', False)))
            page.set_viewport_size({'width': 640, 'height': 420})
            page.set_content(f'<html><body style="margin:20px;display:flex;gap:40px;background:#e9eef5">{row}</body></html>')
            page.wait_for_timeout(200)
            page.screenshot(path=str(out / 'icon-preview.png'))
            print(out / 'icon-preview.png')
            return
        OUT.mkdir(exist_ok=True)
        (OUT / 'icon.svg').write_text(art(), encoding='utf-8')
        render(page, art(px=512), 512, OUT / 'icon-512.png')
        render(page, art(px=192), 192, OUT / 'icon-192.png')
        render(page, art(scale=0.8, rounded=False, px=512), 512, OUT / 'icon-maskable-512.png', transparent=False)
        render(page, art(rounded=False, px=180), 180, OUT / 'apple-touch-icon.png', transparent=False)
        render(page, art(ring=False, px=32), 32, OUT / 'favicon-32.png')
        render(page, badge(96), 96, OUT / 'badge-96.png')
        b.close()
    print('Ikonice:', ', '.join(f.name for f in sorted(OUT.glob('*'))))


if __name__ == '__main__':
    main()
