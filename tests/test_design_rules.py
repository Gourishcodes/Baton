"""Design rules for the Liquid Glass visual system, enforced on computed styles in a real browser.

Run against the live app:
    BATON_URL=http://localhost:8000 pytest tests/test_design_rules.py -q
Run against the static reference page:
    pytest tests/test_design_rules.py -q
"""
import functools
import http.server
import os
import re
import pathlib
import socketserver
import threading
import pytest
from playwright.sync_api import sync_playwright

BASE = os.environ.get("BATON_URL")
ROOT = pathlib.Path(__file__).resolve().parent.parent
REF = ROOT / "docs" / "design-reference.html"

ROUTES = [
    "/",
    "/case/1/sources",
    "/case/1/claims",
    "/case/1/gaps",
    "/case/1/conflicts",
    "/case/1/timeline",
    "/case/1/handover",
    "/case/1/approvals",
    "/trust",
]
PERSONAS = ["leaver", "lead", "successor"]

ALLOWED_FONT_SUBSTRINGS = {
    "-apple-system",
    "BlinkMacSystemFont",
    "SF Pro",
    "system-ui",
    "IBM Plex Sans",
    "IBM Plex Mono",
    "Newsreader",
    "Menlo",
    "Consolas",
    "monospace",
    "sans-serif",
    "serif",
    "Georgia",
}

EMOJI = re.compile("[\U0001F300-\U0001FAFF\u2600-\u26FF\u2700-\u27BF]")

AUDIT_JS = r"""
() => {
  const out = [];
  const px = v => parseFloat(v) || 0;

  // 1. Check fixed .webp wallpaper presence and load state
  const wp = document.getElementById('baton-wallpaper');
  if (!wp) {
    out.push(['wallpaper-missing', 'img#baton-wallpaper', 'Element not found']);
  } else {
    const cs = getComputedStyle(wp);
    if (!wp.src.includes('.webp') || !wp.complete || wp.naturalWidth === 0) {
      out.push(['wallpaper-broken', 'img#baton-wallpaper', `${wp.src} (complete=${wp.complete}, w=${wp.naturalWidth})`]);
    }
    if (cs.position !== 'fixed' || cs.objectFit !== 'cover') {
      out.push(['wallpaper-layout', 'img#baton-wallpaper', `position=${cs.position}, objectFit=${cs.objectFit}`]);
    }
  }

  // 2. Check that liquid-glass SVG filters are actually mounted on glass chrome
  const glassFilters = Array.from(document.querySelectorAll('.lg-c-layer, .lg-b-refract'))
    .filter(el => {
      const cs = getComputedStyle(el);
      return cs.filter && cs.filter.includes('url(');
    });
  if (glassFilters.length === 0) {
    out.push(['refraction-missing', 'page', 'No active liquid-glass SVG url() filter found']);
  }

  // 3. Contrast helper (composite rgba over theme paper base)
  const parseColor = (str) => {
    const m = str.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const parts = m[1].split(/[\s,/]+/).map(Number);
    return { r: parts[0], g: parts[1], b: parts[2], a: parts.length >= 4 ? parts[3] : 1 };
  };
  const composite = (fg, bg) => {
    const a = fg.a;
    return {
      r: fg.r * a + bg.r * (1 - a),
      g: fg.g * a + bg.g * (1 - a),
      b: fg.b * a + bg.b * (1 - a),
      a: 1,
    };
  };
  const lum = (c) => {
    const f = (v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  const ratio = (c1, c2) => {
    const l1 = lum(c1), l2 = lum(c2);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };
  const effectiveBg = (el) => {
    const stack = [];
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const c = parseColor(getComputedStyle(cur).backgroundColor);
      if (c && c.a > 0) stack.unshift(c);
      cur = cur.parentElement;
    }
    const base = document.documentElement.getAttribute('data-theme') === 'dark'
      ? { r: 40, g: 57, b: 72, a: 1 }
      : { r: 180, g: 204, b: 222, a: 1 };
    return stack.reduce((acc, c) => composite(c, acc), base);
  };

  for (const sel of ['.hero-subtitle', '.claim:not(.claim--redacted) .text', '.claim--superseded .text', '.srcline .t', '.srcline--cited .t', '.wire']) {
    const el = document.querySelector(sel);
    if (!el) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const fg = parseColor(cs.color);
    if (!fg) continue;
    const bg = effectiveBg(el);
    const cr = ratio(composite(fg, bg), bg);
    if (cr < 4.5) {
      out.push(['contrast-fail', sel, `ratio=${cr.toFixed(2)} (<4.5) fg=${cs.color}`]);
    }
  }

  // 4. Audit elements for radii, glass shadows, and fonts
  let hasGlassOrCard = false;
  let hasConcentricRadius = false;

  for (const el of document.querySelectorAll('body, body *')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || el.closest('script,style,svg')) continue;
    const id = el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : '');

    if ((cs.backdropFilter && cs.backdropFilter !== 'none') || (cs.filter && cs.filter.includes('url'))) {
      hasGlassOrCard = true;
    }
    if (cs.boxShadow && cs.boxShadow !== 'none') {
      hasGlassOrCard = true;
    }

    for (const k of ['borderTopLeftRadius','borderTopRightRadius','borderBottomLeftRadius','borderBottomRightRadius']) {
      if (px(cs[k]) >= 6) {
        hasConcentricRadius = true;
        break;
      }
    }

    const fam = cs.fontFamily.replace(/["']/g, '').trim();
    if (el.childNodes.length && Array.from(el.childNodes).some(n => n.nodeType === 3 && n.textContent.trim())) {
      out.push(['font', id, fam]);
    }
  }

  if (!hasGlassOrCard) out.push(['glass-missing', 'page', 'No glass material or depth shadow found']);
  if (!hasConcentricRadius) out.push(['radius-missing', 'page', 'No concentric corner radii found']);

  out.push(['scroll', 'document', document.documentElement.scrollWidth + '/' + window.innerWidth]);
  out.push(['text', 'body', document.body.innerText]);

  return out;
}
"""


def audit(page):
    problems = []
    for kind, where, val in page.evaluate(AUDIT_JS):
        if kind in ("wallpaper-missing", "wallpaper-broken", "wallpaper-layout", "refraction-missing", "contrast-fail", "glass-missing", "radius-missing"):
            problems.append(f"{kind}: <{where}> {val}")
        elif kind == "font":
            if not any(sub.lower() in val.lower() for sub in ALLOWED_FONT_SUBSTRINGS):
                problems.append(f"unauthorized font: <{where}> uses {val!r}")
        elif kind == "scroll":
            sw, iw = map(int, val.split("/"))
            if sw > iw:
                problems.append(f"horizontal scroll: page is {sw}px wide in a {iw}px window")
        elif kind == "text" and EMOJI.search(val):
            problems.append("emoji found in page text")

    seen, uniq = set(), []
    for p in problems:
        if p not in seen:
            seen.add(p)
            uniq.append(p)
    return uniq


def _visit(browser, url, viewport, persona=None, theme="light"):
    ctx = browser.new_context(viewport=viewport)
    if persona and BASE:
        ctx.request.post(BASE + "/role", form={"role": persona})
    page = ctx.new_page()
    page.add_init_script(f"""
        try {{
            localStorage.setItem('theme', '{theme}');
            document.documentElement.setAttribute('data-theme', '{theme}');
        }} catch(e) {{}}
    """)
    page.goto(url)
    page.wait_for_timeout(500)
    return ctx, page


class _QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


@pytest.fixture(scope="module")
def static_ref_url():
    if BASE:
        yield None
        return
    handler = functools.partial(_QuietHandler, directory=str(ROOT))
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    t = threading.Thread(target=httpd.serve_forever, daemon=True)
    t.start()
    try:
        yield f"http://127.0.0.1:{port}/docs/design-reference.html"
    finally:
        httpd.shutdown()
        httpd.server_close()


@pytest.mark.parametrize(
    "viewport",
    [{"width": 1440, "height": 900}, {"width": 390, "height": 844}],
    ids=["desktop", "phone"],
)
@pytest.mark.parametrize("theme", ["light", "dark"], ids=["light", "dark"])
def test_design_rules(viewport, theme, static_ref_url):
    targets = [(BASE + r, p) for r in ROUTES for p in PERSONAS] if BASE else [(static_ref_url, None)]
    failures = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for url, persona in targets:
            ctx, page = _visit(browser, url, viewport, persona, theme=theme)
            for p in audit(page):
                failures.append(f"{url} [{persona}|{theme}] {p}")
            ctx.close()
        browser.close()
    assert not failures, "\n" + "\n".join(failures[:40])
