// Baton Liquid Glass Client Layer + 240Hz Spring Physics
import { createGlass, reducedMotion } from './vendor/liquid-glass.js';
import {
  installMotion,
  animate,
  settled,
  SPRING,
  DampedSpring,
  isMotionReduced,
} from './motion.js';

installMotion();

const reducedTransparency =
  typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-transparency: reduce)') : { matches: false };

// Track active glass instances by owner container so HTMX swaps and removals clean up cleanly
const activeInstances = new Map();
const patternCSurfaces = new Set();
let syncFrame = 0;

function registerInstance(scopeKey, destroyFn) {
  if (!activeInstances.has(scopeKey)) activeInstances.set(scopeKey, new Set());
  activeInstances.get(scopeKey).add(destroyFn);
}

function destroyScope(scopeKey) {
  const set = activeInstances.get(scopeKey);
  if (!set) return;
  for (const fn of set) {
    try { fn(); } catch (e) {}
  }
  set.clear();
}

// 1. Batched Wallpaper Alignment Sync (Pattern C)
function syncAllBackdropCopies(scrollOnly = false) {
  syncFrame = 0;
  const wp = document.getElementById('baton-wallpaper');
  if (!wp) return;
  const sr = wp.getBoundingClientRect();
  if (!sr.width || !sr.height) return;

  const entries = [];
  for (const s of patternCSurfaces) {
    if (!s.host.isConnected) continue;
    if (scrollOnly && s.isFixed) continue;
    const lr = s.layer.getBoundingClientRect();
    entries.push({ s, lr });
  }
  for (const { s, lr } of entries) {
    const dx = sr.left - lr.left;
    const dy = sr.top - lr.top;
    const key = `${sr.width}|${sr.height}|${dx.toFixed(1)}|${dy.toFixed(1)}|${wp.src}`;
    if (key === s.lastAlignKey) continue;
    s.lastAlignKey = key;
    if (s.copy.src !== wp.src) s.copy.src = wp.src;
    s.copy.style.width = `${sr.width}px`;
    s.copy.style.height = `${sr.height}px`;
    s.copy.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
  }
}

let pendingScrollOnly = true;
function scheduleBackdropSync(scrollOnly = false) {
  if (!scrollOnly) pendingScrollOnly = false;
  if (syncFrame) return;
  syncFrame = requestAnimationFrame(() => {
    const flag = pendingScrollOnly;
    pendingScrollOnly = true;
    syncAllBackdropCopies(flag);
  });
}

window.addEventListener('scroll', () => scheduleBackdropSync(true), { capture: true, passive: true });
window.addEventListener('resize', () => scheduleBackdropSync(false));

// Pattern C: Glass surface with exact aligned copy of #baton-wallpaper
function mountPatternC(host, opts = {}, scopeKey = 'shell') {
  if (!host || reducedTransparency.matches) return null;
  const wp = document.getElementById('baton-wallpaper');
  if (!wp) return null;

  // Clean up any previous stage on this host
  host.querySelector(':scope > .lg-c-stage')?.remove();

  const stage = document.createElement('span');
  stage.className = 'lg-c-stage';
  stage.setAttribute('aria-hidden', 'true');

  const layer = document.createElement('span');
  layer.className = 'lg-c-layer';

  const copy = document.createElement('img');
  copy.className = 'lg-c-copy';
  copy.src = wp.src;
  copy.alt = '';
  copy.loading = 'eager';

  const tint = document.createElement('span');
  tint.className = 'lg-c-tint';

  layer.appendChild(copy);
  stage.append(layer, tint);
  host.prepend(stage);
  host.classList.add('has-lg-glass');

  const glass = createGlass(layer, {
    fit: true,
    clip: true,
    mapScale: opts.mapScale ?? 1,
    radius: opts.radius ?? 16,
    refraction: opts.refraction ?? 22,
    bezel: opts.bezel ?? 0.35,
    curvature: opts.curvature ?? 4,
    chroma: opts.chroma ?? 0,
    blur: opts.blur ?? 1.0,
    specular: opts.specular ?? 0.62,
    specularWidth: opts.specularWidth ?? 2,
  });

  const surface = { host, layer, copy, lastAlignKey: '', isFixed: !!opts.fixed };
  patternCSurfaces.add(surface);

  const ro = new ResizeObserver(() => scheduleBackdropSync(false));
  ro.observe(host);
  if (!wp.complete) wp.addEventListener('load', () => scheduleBackdropSync(false), { once: true });
  scheduleBackdropSync(false);

  const destroy = () => {
    patternCSurfaces.delete(surface);
    ro.disconnect();
    glass.destroy();
    stage.remove();
    host.classList.remove('has-lg-glass');
  };
  registerInstance(scopeKey, destroy);
  return destroy;
}

// Pattern B: GPU-composited Liquid selection indicator with spring motion
function mountPatternB(container, itemSelector, activeSelector, opts = {}, scopeKey = 'shell') {
  if (!container || reducedTransparency.matches) return null;
  const items = Array.from(container.querySelectorAll(itemSelector));
  if (!items.length) return null;

  container.querySelector(':scope > .lg-b-shadow')?.remove();
  container.querySelector(':scope > .lg-b-refract')?.remove();

  const shadow = document.createElement('span');
  shadow.className = 'lg-b-shadow';
  shadow.setAttribute('aria-hidden', 'true');

  const refract = document.createElement('span');
  refract.className = 'lg-b-refract';
  refract.setAttribute('aria-hidden', 'true');

  container.append(shadow, refract);
  container.classList.add('has-lg-b');

  const vertical = !!opts.vertical;
  const radius = opts.radius ?? 10;

  let activeEl = container.querySelector(activeSelector) || items[0];
  const rectOf = (el) => ({
    x: Math.round(el.offsetLeft),
    y: Math.round(el.offsetTop),
    w: Math.max(4, Math.round(el.offsetWidth)),
    h: Math.max(4, Math.round(el.offsetHeight)),
  });

  let cur = rectOf(activeEl);
  let targetSize = { w: cur.w, h: cur.h };
  let startPos = { x: cur.x, y: cur.y };

  // Set initial pill geometry before mounting single-pass liquid glass (never mutating filter.id per frame)
  const initR = Math.min(radius, cur.w / 2, cur.h / 2);
  refract.style.width = `${cur.w}px`;
  refract.style.height = `${cur.h}px`;
  refract.style.borderRadius = `${initR}px`;

  const glass = createGlass(refract, {
    fit: true,
    mapScale: opts.mapScale ?? 1,
    radius: initR,
    refraction: opts.refraction ?? 7,
    bezel: opts.bezel ?? 0.45,
    curvature: opts.curvature ?? 4,
    chroma: 0,
    blur: 0,
    specular: opts.specular ?? 0.65,
    specularWidth: opts.specularWidth ?? 1.5,
  });

  // Restore previous pill position on page navigation if stored
  if (opts.storageKey) {
    try {
      const prev = sessionStorage.getItem(opts.storageKey);
      if (prev) {
        const parsed = JSON.parse(prev);
        if (typeof parsed.x === 'number' && typeof parsed.y === 'number' && parsed.w > 0 && parsed.h > 0) {
          startPos = { x: parsed.x, y: parsed.y };
          cur = { ...cur, x: parsed.x, y: parsed.y };
        }
      }
    } catch (e) {}
  }

  let vx = 0;
  let vy = 0;
  let lastBoxW = cur.w;
  let lastBoxH = cur.h;
  const render = () => {
    const w = targetSize.w;
    const h = targetSize.h;
    const r = Math.min(radius, w / 2, h / 2);

    if (w !== lastBoxW || h !== lastBoxH) {
      lastBoxW = w;
      lastBoxH = h;
      refract.style.width = `${w}px`;
      refract.style.height = `${h}px`;
      refract.style.borderRadius = `${r}px`;
      shadow.style.width = `${w}px`;
      shadow.style.height = `${h}px`;
      shadow.style.borderRadius = `${r}px`;
      glass.update({ radius: r });
    } else if (!shadow.style.width) {
      shadow.style.width = `${w}px`;
      shadow.style.height = `${h}px`;
      shadow.style.borderRadius = `${r}px`;
    }

    const stretchX = vertical ? 1 : Math.min(1.06, 1 + Math.abs(xs.velocity) * 0.00018);
    const stretchY = vertical ? Math.min(1.06, 1 + Math.abs(ys.velocity) * 0.00018) : 1;
    const tx = `translate3d(${cur.x.toFixed(1)}px, ${cur.y.toFixed(1)}px, 0) scale(${stretchX.toFixed(3)}, ${stretchY.toFixed(3)})`;
    refract.style.transform = tx;
    shadow.style.transform = tx;
  };

  const stiffness = opts.stiffness ?? 340;
  const dampingRatio = opts.dampingRatio ?? 0.86;
  const xs = new DampedSpring(cur.x, stiffness, dampingRatio);
  const ys = new DampedSpring(cur.y, stiffness, dampingRatio);
  let rafId = 0;
  let lastTick = 0;

  const stopSpringLoop = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    lastTick = 0;
  };

  const tick = (now) => {
    rafId = 0;
    const dt = lastTick ? (now - lastTick) / 1000 : 1 / 120;
    lastTick = now;
    cur.x = xs.step(dt);
    cur.y = ys.step(dt);
    render();
    if (!xs.isAtRest(0.05) || !ys.isAtRest(0.05)) {
      rafId = requestAnimationFrame(tick);
    } else {
      xs.snap(xs.target);
      ys.snap(ys.target);
      cur.x = xs.target;
      cur.y = ys.target;
      lastTick = 0;
      render();
    }
  };

  const moveTo = (el, immediate = false) => {
    if (!el) return;
    activeEl = el;
    const r = rectOf(el);
    if (!r.w || !r.h) return;
    targetSize = { w: r.w, h: r.h };
    if (immediate || isMotionReduced()) {
      stopSpringLoop();
      xs.snap(r.x);
      ys.snap(r.y);
      cur.x = r.x;
      cur.y = r.y;
      render();
      return;
    }
    xs.setTarget(r.x);
    ys.setTarget(r.y);
    if (!rafId) {
      lastTick = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  };

  // Start from previous stored pill position and spring smoothly after initial paint
  const targetRect = rectOf(activeEl);
  const hasStoredShift = opts.storageKey && (vertical ? startPos.y !== targetRect.y : startPos.x !== targetRect.x);
  if (hasStoredShift && !isMotionReduced()) {
    targetSize = { w: targetRect.w, h: targetRect.h };
    render();
    requestAnimationFrame(() => requestAnimationFrame(() => moveTo(activeEl, false)));
  } else {
    moveTo(activeEl, true);
  }

  if (opts.storageKey) {
    const saveCur = () => {
      try {
        const r = rectOf(activeEl);
        sessionStorage.setItem(opts.storageKey, JSON.stringify(r));
      } catch (e) {}
    };
    items.forEach((item) => {
      item.addEventListener('pointerdown', saveCur);
      item.addEventListener('click', saveCur);
    });
  }

  const ro = new ResizeObserver(() => {
    moveTo(activeEl, true);
  });
  ro.observe(container);

  const destroy = () => {
    ro.disconnect();
    stopSpringLoop();
    glass.destroy();
    shadow.remove();
    refract.remove();
    container.classList.remove('has-lg-b');
  };
  registerInstance(scopeKey, destroy);
  return { moveTo, destroy };
}

// Pattern D: Backdrop refraction in Chromium, frosted blur elsewhere
function mountPatternD(el, opts = {}, scopeKey = 'shell') {
  if (!el || reducedTransparency.matches) return null;
  const g = createGlass(el, {
    mode: 'backdrop',
    fit: true,
    radius: opts.radius ?? 0,
    refraction: opts.refraction ?? 16,
    bezel: opts.bezel ?? 0.6,
    curvature: opts.curvature ?? 3.5,
    chroma: 0,
    blur: opts.blur ?? 2,
    specular: opts.specular ?? 0.5,
    specularWidth: opts.specularWidth ?? 1.5,
    fallback: 'blur(22px) saturate(180%)',
  });
  const destroy = () => g.destroy();
  registerInstance(scopeKey, destroy);
  return destroy;
}

// 2. Scroll Cited Line to Vertical Center
function scrollCitedToCenter() {
  const d = document.getElementById('drawer');
  if (!d) return;
  const c = d.querySelector('.srcline--cited');
  if (!c) return;
  const h = d.querySelector('.drawer-header')?.offsetHeight || d.querySelector('header')?.offsetHeight || 0;
  const f = d.querySelector('.drawer-footer')?.offsetHeight || d.querySelector('footer')?.offsetHeight || 0;
  const dr = d.getBoundingClientRect();
  const cr = c.getBoundingClientRect();
  const visibleH = d.clientHeight - h - f;
  const delta = (cr.top - (dr.top + h)) - (visibleH / 2) + (c.clientHeight / 2);
  d.scrollTop += delta;
}

// 3. Theme Management with View Transitions & Exact Wallpaper Sync
function initThemeController() {
  const themeBtn = document.getElementById('theme-btn');
  if (!themeBtn || themeBtn.dataset.bound) return;
  themeBtn.dataset.bound = '1';

  function syncWallpaper(isDark) {
    const wp = document.getElementById('baton-wallpaper');
    const nextSrc = isDark ? '/static/baton-wallpaper-dark.webp' : '/static/baton-wallpaper-light.webp';
    if (wp && !wp.src.endsWith(nextSrc)) {
      wp.src = nextSrc;
      for (const s of patternCSurfaces) {
        s.lastAlignKey = '';
      }
      scheduleBackdropSync();
    }
  }

  function applyTheme(theme, clickEvent) {
    const isDark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);

    const updateDOM = () => {
      document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
      syncWallpaper(isDark);
      try {
        localStorage.setItem('theme', theme);
      } catch (e) {}
    };

    if (clickEvent && document.startViewTransition && !reducedMotion.matches) {
      const x = clickEvent.clientX;
      const y = clickEvent.clientY;
      const endRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
      );

      const transition = document.startViewTransition(() => updateDOM());
      transition.ready.then(() => {
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${endRadius}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: 380,
            easing: 'cubic-bezier(0.2, 0, 0, 1)',
            pseudoElement: '::view-transition-new(root)',
          }
        );
      });
    } else {
      updateDOM();
    }
  }

  themeBtn.addEventListener('click', (e) => {
    let current = 'system';
    try {
      current = localStorage.getItem('theme') || 'system';
    } catch (e) {}

    let next = 'dark';
    if (current === 'system') {
      const isSystemDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      next = isSystemDark ? 'light' : 'dark';
    } else if (current === 'dark') {
      next = 'light';
    } else {
      next = 'dark';
    }

    applyTheme(next, e);
  });
}

// 4. Platform Shortcut Label + Command Palette
function initCommandPalette() {
  const kbd = document.getElementById('cmd-kbd');
  if (kbd) {
    const isMac = /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '');
    kbd.textContent = isMac ? '\u2318K' : 'Ctrl K';
  }

  const dialog = document.getElementById('cmd-palette');
  const trigger = document.getElementById('cmd-trigger');
  const input = document.getElementById('cmd-input');
  const list = document.getElementById('cmd-list');
  if (!dialog || !list || dialog.dataset.bound) return;
  dialog.dataset.bound = '1';

  let selectedIdx = 0;
  const getNavLinks = () =>
    Array.from(document.querySelectorAll('#sidebar-nav .nav-item a')).map((a) => ({
      label: a.childNodes[0]?.textContent?.trim() || a.textContent.trim(),
      href: a.getAttribute('href'),
      badge: a.querySelector('.num')?.textContent?.trim() || '',
    }));

  function renderList(query = '') {
    const q = query.trim().toLowerCase();
    const items = getNavLinks().filter((it) => !q || it.label.toLowerCase().includes(q));
    list.innerHTML = '';
    selectedIdx = Math.min(selectedIdx, Math.max(0, items.length - 1));
    items.forEach((it, idx) => {
      const a = document.createElement('a');
      a.className = 'cmd-item';
      a.href = it.href;
      a.setAttribute('role', 'option');
      a.setAttribute('aria-selected', idx === selectedIdx ? 'true' : 'false');
      a.innerHTML = `<span>${it.label}</span>${it.badge ? `<span class="num">${it.badge}</span>` : ''}`;
      list.appendChild(a);
    });
  }

  function openPalette() {
    if (dialog.open) return;
    selectedIdx = 0;
    if (input) input.value = '';
    renderList('');
    dialog.showModal();
    const panel = dialog.querySelector('.cmd-panel');
    if (panel) {
      animate(
        panel,
        [
          { opacity: 0, transform: 'translate3d(0, 10px, 0) scale(0.97)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 360, easing: SPRING.pop },
      );
    }
    input?.focus();
  }

  function closePalette() {
    if (dialog.open) dialog.close();
  }

  trigger?.addEventListener('click', openPalette);
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) closePalette();
  });

  input?.addEventListener('input', () => {
    selectedIdx = 0;
    renderList(input.value);
  });

  input?.addEventListener('keydown', (e) => {
    const items = Array.from(list.querySelectorAll('.cmd-item'));
    if (!items.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      selectedIdx = (selectedIdx + 1) % items.length;
      items.forEach((el, i) => el.setAttribute('aria-selected', i === selectedIdx ? 'true' : 'false'));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      selectedIdx = (selectedIdx - 1 + items.length) % items.length;
      items.forEach((el, i) => el.setAttribute('aria-selected', i === selectedIdx ? 'true' : 'false'));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      items[selectedIdx]?.click();
    }
  });

  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (dialog.open) closePalette();
      else openPalette();
    }
  });

  window.openCommandPalette = openPalette;
  window.closeCommandPalette = closePalette;
}

// 5. Mobile More Sheet
function initMobileMore() {
  const btn = document.getElementById('mobile-more-btn');
  const dialog = document.getElementById('mobile-more-sheet');
  const closeBtn = document.getElementById('mobile-more-close');
  const linksEl = document.getElementById('more-links');
  if (!btn || !dialog || !linksEl || dialog.dataset.bound) return;
  dialog.dataset.bound = '1';

  btn.addEventListener('click', () => {
    linksEl.innerHTML = '';
    document.querySelectorAll('#sidebar-nav .nav-item a').forEach((a) => {
      const link = document.createElement('a');
      link.href = a.getAttribute('href');
      const label = a.childNodes[0]?.textContent?.trim() || a.textContent.trim();
      const badge = a.querySelector('.num')?.textContent?.trim() || '';
      link.innerHTML = `<span>${label}</span>${badge ? `<span class="num">${badge}</span>` : ''}`;
      linksEl.appendChild(link);
    });
    dialog.showModal();
    const panel = dialog.querySelector('.more-panel');
    if (panel) {
      animate(
        panel,
        [
          { opacity: 0, transform: 'translate3d(0, 16px, 0)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 420, easing: SPRING.standard },
      );
    }
  });

  closeBtn?.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
}

// 6. Claims Controls: Basis Filter (Pattern B), Type Menu Popover, Demo Dismiss
let basisPillCtrl = null;

function updateBasisCountsFromLedger() {
  const bar = document.getElementById('basis-filter-bar');
  const ledger = document.querySelector('#ledger-content .ledger');
  if (!bar || !ledger) return;

  const claims = Array.from(ledger.querySelectorAll('.claim:not(.claim--redacted)'));
  const counts = { all: claims.length, sourced: 0, attested: 0, inferred: 0, conflict: 0, unknown: 0 };
  for (const c of claims) {
    if (c.classList.contains('claim--conflict')) counts.conflict++;
    else if (c.classList.contains('claim--sourced')) counts.sourced++;
    else if (c.classList.contains('claim--attested')) counts.attested++;
    else if (c.classList.contains('claim--inferred')) counts.inferred++;
    else counts.unknown++;
  }
  for (const [k, v] of Object.entries(counts)) {
    const el = bar.querySelector(`[data-basis-count="${k}"]`);
    if (el) el.textContent = String(v);
  }
}

function initClaimsControls() {
  // Dismissible demo strip
  const demoStrip = document.getElementById('demo-strip');
  const dismissBtn = document.getElementById('demo-dismiss-btn');
  if (demoStrip) {
    try {
      if (sessionStorage.getItem('baton_demo_dismissed') === '1') {
        demoStrip.style.display = 'none';
      }
    } catch (e) {}
    if (dismissBtn && !dismissBtn.dataset.bound) {
      dismissBtn.dataset.bound = '1';
      dismissBtn.addEventListener('click', () => {
        demoStrip.style.display = 'none';
        try { sessionStorage.setItem('baton_demo_dismissed', '1'); } catch (e) {}
      });
    }
  }

  // Evidence-basis client-side segmented filter (Pattern C on snug track shell + Pattern B on scrolling track)
  const basisTrackGlass = document.getElementById('basis-track-glass');
  const basisBar = document.getElementById('basis-filter-bar');
  if (basisBar && !basisBar.dataset.bound) {
    basisBar.dataset.bound = '1';
    if (basisTrackGlass) {
      mountPatternC(basisTrackGlass, { radius: 12, refraction: 18, bezel: 0.65, curvature: 3.5, chroma: 0, blur: 1.0, specular: 0.58 }, 'claims-controls');
      basisBar.style.background = 'transparent';
    } else {
      mountPatternC(basisTrackGlass || basisBar, { radius: 12, refraction: 18, bezel: 0.65, curvature: 3.5, chroma: 0, blur: 1.0, specular: 0.58 }, 'claims-controls');
    }
    basisPillCtrl = mountPatternB(basisBar, '.basis-btn', '.basis-btn.active', { radius: 9, refraction: 7, bezel: 0.42, chroma: 0 }, 'claims-controls');

    // Scroll cues for phone horizontal scroll
    const cueLeft = document.getElementById('basis-cue-left');
    const cueRight = document.getElementById('basis-cue-right');
    const updateScrollCues = () => {
      if (!cueLeft || !cueRight) return;
      const overflow = basisBar.scrollWidth > basisBar.clientWidth + 2;
      if (!overflow) {
        cueLeft.hidden = true;
        cueRight.hidden = true;
        basisBar.style.maskImage = '';
        basisBar.style.webkitMaskImage = '';
        return;
      }
      const atLeft = basisBar.scrollLeft <= 4;
      const atRight = basisBar.scrollLeft + basisBar.clientWidth >= basisBar.scrollWidth - 4;
      cueLeft.hidden = atLeft;
      cueRight.hidden = atRight;
      const leftFade = atLeft ? 'black 0%' : 'transparent 0%, black 14px';
      const rightFade = atRight ? 'black 100%' : 'black calc(100% - 14px), transparent 100%';
      const mask = `linear-gradient(to right, ${leftFade}, ${rightFade})`;
      basisBar.style.maskImage = mask;
      basisBar.style.webkitMaskImage = mask;
    };
    basisBar.addEventListener('scroll', updateScrollCues, { passive: true });
    window.addEventListener('resize', updateScrollCues);
    cueLeft?.addEventListener('click', () => basisBar.scrollBy({ left: -140, behavior: 'smooth' }));
    cueRight?.addEventListener('click', () => basisBar.scrollBy({ left: 140, behavior: 'smooth' }));
    requestAnimationFrame(updateScrollCues);

    basisBar.addEventListener('click', (e) => {
      const btn = e.target.closest('.basis-btn');
      if (!btn) return;
      const basis = btn.dataset.basis;
      basisBar.querySelectorAll('.basis-btn').forEach((b) => {
        b.classList.remove('active');
        b.setAttribute('aria-checked', 'false');
      });
      btn.classList.add('active');
      btn.setAttribute('aria-checked', 'true');
      basisPillCtrl?.moveTo(btn, false);
      btn.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });

      const claims = document.querySelectorAll('.ledger .claim');
      let shownCount = 0;
      claims.forEach((c) => {
        const match =
          basis === 'all' ||
          (!c.classList.contains('claim--redacted') &&
            (basis === 'unknown'
              ? !c.classList.contains('claim--sourced') &&
                !c.classList.contains('claim--attested') &&
                !c.classList.contains('claim--inferred') &&
                !c.classList.contains('claim--conflict')
              : c.classList.contains(`claim--${basis}`)));
        c.style.display = match ? '' : 'none';
        if (match && !c.classList.contains('claim--redacted')) shownCount++;
      });
      const emptyMsg = document.getElementById('empty-basis-msg');
      if (emptyMsg) emptyMsg.hidden = shownCount > 0 || basis === 'all';
    });
  }

  // Compact Type Filter Dropdown Menu
  const trigger = document.getElementById('type-menu-trigger');
  const popover = document.getElementById('type-menu-popover');
  const labelEl = document.getElementById('type-menu-label');
  if (trigger && popover && !trigger.dataset.bound) {
    trigger.dataset.bound = '1';

    const closeMenu = () => {
      popover.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
    };

    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = popover.hidden;
      popover.hidden = !willOpen;
      trigger.setAttribute('aria-expanded', String(willOpen));
      if (willOpen) {
        animate(
          popover,
          [
            { opacity: 0, transform: 'translate3d(0, -6px, 0) scale(0.96)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 320, easing: SPRING.pop },
        );
      }
    });

    popover.addEventListener('click', (e) => {
      const item = e.target.closest('.type-menu-item');
      if (!item) return;
      popover.querySelectorAll('.type-menu-item').forEach((it) => it.setAttribute('aria-pressed', 'false'));
      item.setAttribute('aria-pressed', 'true');
      const nrBtn = document.querySelector('.needs-review-chip');
      if (nrBtn) nrBtn.setAttribute('aria-pressed', 'false');
      if (labelEl) labelEl.textContent = `Type: ${item.dataset.typeLabel || 'All'}`;
      closeMenu();
    });

    const nrBtn = document.querySelector('.needs-review-chip');
    if (nrBtn && !nrBtn.dataset.bound) {
      nrBtn.dataset.bound = '1';
      nrBtn.addEventListener('click', () => {
        const nextPressed = nrBtn.getAttribute('aria-pressed') !== 'true';
        nrBtn.setAttribute('aria-pressed', String(nextPressed));
        if (nextPressed) {
          popover.querySelectorAll('.type-menu-item').forEach((it) => it.setAttribute('aria-pressed', 'false'));
          if (labelEl) labelEl.textContent = 'Type: All';
        }
      });
    }

    document.addEventListener('click', (e) => {
      if (!popover.hidden && !e.target.closest('#type-menu')) closeMenu();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !popover.hidden) closeMenu();
    });
  }
}

// 7. Drawer Interactions (Pattern D on header/footer, Esc, drag-to-dismiss, origin growth)
let lastCiteRect = null;
document.addEventListener('click', (e) => {
  const cite = e.target.closest('.cite');
  if (cite) {
    lastCiteRect = cite.getBoundingClientRect();
  }
});

function closeDrawer() {
  destroyScope('drawer');
  const d = document.getElementById('drawer');
  if (d) d.remove();
  document.getElementById('ledger-container')?.classList.remove('main-with-drawer');
}

function initDrawerInteractions() {
  destroyScope('drawer');
  const drawer = document.getElementById('drawer');
  if (!drawer || !drawer.querySelector('.drawer-header, header')) return;

  // Drawer header & footer use GPU-accelerated CSS backdrop-filter (--glass-fallback)
  // so scrolling long source files inside #drawer runs at 60/120fps without SVG backdrop stalls.
  const header = drawer.querySelector('.drawer-header') || drawer.querySelector('header');

  // Anchor opening transform-origin near the clicked citation if available
  if (lastCiteRect && !reducedMotion.matches) {
    const dr = drawer.getBoundingClientRect();
    const ox = Math.max(0, Math.min(dr.width, lastCiteRect.left - dr.left + lastCiteRect.width / 2));
    const oy = Math.max(0, Math.min(dr.height, lastCiteRect.top - dr.top + lastCiteRect.height / 2));
    drawer.style.transformOrigin = `${ox}px ${oy}px`;
    lastCiteRect = null;
  }

  if (!drawer.dataset.bound) {
    drawer.dataset.bound = '1';

    if (header) {
      let startY = 0, startX = 0, currentY = 0, currentX = 0, isDragging = false;
      let lastTime = 0, velocityY = 0, velocityX = 0;

      header.addEventListener('pointerdown', (e) => {
        if (e.target.closest('button')) return;
        isDragging = true;
        startY = e.clientY;
        startX = e.clientX;
        currentY = startY;
        currentX = startX;
        lastTime = performance.now();
        header.setPointerCapture(e.pointerId);
      });

      header.addEventListener('pointermove', (e) => {
        if (!isDragging) return;
        const now = performance.now();
        const dt = now - lastTime;
        if (dt > 0) {
          velocityY = (e.clientY - currentY) / dt;
          velocityX = (e.clientX - currentX) / dt;
        }
        currentY = e.clientY;
        currentX = e.clientX;
        lastTime = now;

        if (window.innerWidth <= 899) {
          const dy = Math.max(0, currentY - startY);
          drawer.style.transform = `translateY(${dy}px)`;
        } else {
          const dx = Math.max(0, currentX - startX);
          drawer.style.transform = `translateX(${dx}px)`;
        }
      });

      const endDrag = () => {
        if (!isDragging) return;
        isDragging = false;
        const snapBack = () => {
          const from = drawer.style.transform || 'none';
          drawer.style.transform = '';
          const anim = animate(
            drawer,
            [{ transform: from }, { transform: 'none' }],
            { duration: 400, easing: SPRING.standard },
          );
          settled(anim).then(() => { drawer.style.transform = ''; });
        };
        if (window.innerWidth <= 899) {
          const dy = currentY - startY;
          if (dy > 110 || velocityY > 0.5) closeDrawer();
          else snapBack();
        } else {
          const dx = currentX - startX;
          if (dx > 100 || velocityX > 0.5) closeDrawer();
          else snapBack();
        }
      };

      header.addEventListener('pointerup', endDrag);
      header.addEventListener('pointercancel', endDrag);
    }
  }
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const cmd = document.getElementById('cmd-palette');
    if (cmd && cmd.open) return;
    if (document.getElementById('drawer')?.querySelector('.drawer-header, header')) {
      closeDrawer();
    }
  }
});

// 8. Keyboard Shortcuts for Claims Triage (J/K/A/E/R/Enter)
let kbdBound = false;
function initKeyboardTriage() {
  if (kbdBound) return;
  kbdBound = true;
  let selectedIndex = 0;
  const getClaims = () => Array.from(document.querySelectorAll('.ledger .claim:not(.claim--redacted)')).filter((c) => c.style.display !== 'none');

  function selectClaim(index) {
    const claims = getClaims();
    if (!claims.length) return;
    selectedIndex = Math.max(0, Math.min(index, claims.length - 1));
    claims.forEach((c, i) => {
      c.setAttribute('aria-selected', i === selectedIndex ? 'true' : 'false');
      if (i === selectedIndex) {
        c.scrollIntoView({ block: 'nearest', behavior: reducedMotion.matches ? 'auto' : 'smooth' });
      }
    });
  }

  document.addEventListener('keydown', (e) => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    if (document.getElementById('cmd-palette')?.open) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const claims = getClaims();
    if (!claims.length) return;
    const current = claims[selectedIndex];

    if (e.key === 'j' || e.key === 'J') {
      selectClaim(selectedIndex + 1);
    } else if (e.key === 'k' || e.key === 'K') {
      selectClaim(selectedIndex - 1);
    } else if (e.key === 'a' || e.key === 'A') {
      if (current?.querySelector('.status--pending')) {
        current.querySelector('.acts .btn--primary')?.click();
      }
    } else if (e.key === 'e' || e.key === 'E') {
      current?.querySelector('.acts button:nth-child(2)')?.click();
    } else if (e.key === 'r' || e.key === 'R') {
      current?.querySelector('.acts .btn--danger, .acts .btn--quiet')?.click();
    } else if (e.key === 'Enter') {
      current?.querySelector('.cite')?.click();
    }
  });

  if (!document.querySelector('.ledger .claim[aria-selected="true"]')) {
    selectClaim(0);
  }
}

// 9. Mount Shell Glass Layers
function initShellGlass() {
  destroyScope('shell');

  const sidebar = document.getElementById('sidebar');
  if (sidebar) {
    mountPatternC(sidebar, {
      fixed: true,
      mapScale: 1,
      radius: 22,
      refraction: 26,
      bezel: 0.30,
      curvature: 4,
      chroma: 0,
      blur: 1.0,
      specular: 0.70,
      specularWidth: 2,
    }, 'shell');
  }

  const sidebarNav = document.getElementById('sidebar-nav');
  if (sidebarNav) {
    mountPatternB(sidebarNav, '.nav-item', '.nav-item.active', {
      vertical: true,
      radius: 12,
      refraction: 8,
      bezel: 0.45,
      chroma: 0,
      specular: 0.65,
      storageKey: 'baton_prev_nav',
    }, 'shell');
  }

  const toolbar = document.getElementById('toolbar');
  if (toolbar) {
    mountPatternC(toolbar, {
      fixed: true,
      mapScale: 1,
      radius: 16,
      refraction: 20,
      bezel: 0.85,
      curvature: 3,
      chroma: 0,
      blur: 1.0,
      specular: 0.65,
      specularWidth: 2,
    }, 'shell');
  }

  const personaSwitch = document.getElementById('persona-switch');
  if (personaSwitch) {
    mountPatternB(personaSwitch, 'button', 'button[aria-checked="true"]', {
      radius: 6,
      refraction: 6,
      bezel: 0.45,
      chroma: 0,
      storageKey: 'baton_prev_persona',
    }, 'shell');
  }

  const mobileTabBar = document.getElementById('mobile-tab-bar');
  if (mobileTabBar) {
    mountPatternC(mobileTabBar, {
      fixed: true,
      mapScale: 1,
      radius: 16,
      refraction: 20,
      bezel: 0.75,
      curvature: 3.5,
      chroma: 0,
      blur: 1.0,
      specular: 0.65,
      specularWidth: 2,
    }, 'shell');
  }

  const handoverToc = document.getElementById('handover-toc');
  if (handoverToc) {
    mountPatternC(handoverToc, {
      fixed: false,
      mapScale: 1,
      radius: 16,
      refraction: 18,
      bezel: 0.45,
      curvature: 3.5,
      chroma: 0,
      blur: 0.9,
      specular: 0.56,
      specularWidth: 1.5,
    }, 'shell');
  }

  const standaloneTopbar = document.getElementById('standalone-topbar');
  if (standaloneTopbar) {
    mountPatternC(standaloneTopbar, {
      fixed: false,
      mapScale: 1,
      radius: 16,
      refraction: 18,
      bezel: 0.75,
      curvature: 3.5,
      chroma: 0,
      blur: 1.0,
      specular: 0.65,
      specularWidth: 2,
    }, 'shell');
  }
}

// 5c. Handover Table of Contents Scroll-Spy & Phone Scroll Cues
function initHandoverToc() {
  const toc = document.getElementById('handover-toc');
  if (!toc || toc.dataset.bound) return;
  toc.dataset.bound = '1';

  const nav = document.getElementById('toc-nav') || toc.querySelector('.toc-nav');
  const cueLeft = document.getElementById('toc-cue-left');
  const cueRight = document.getElementById('toc-cue-right');

  const updateTocCues = () => {
    if (!nav || !cueLeft || !cueRight) return;
    const overflow = nav.scrollWidth > nav.clientWidth + 2;
    if (!overflow) {
      cueLeft.hidden = true;
      cueRight.hidden = true;
      nav.style.maskImage = '';
      nav.style.webkitMaskImage = '';
      return;
    }
    const atLeft = nav.scrollLeft <= 4;
    const atRight = nav.scrollLeft + nav.clientWidth >= nav.scrollWidth - 4;
    cueLeft.hidden = atLeft;
    cueRight.hidden = atRight;
    const leftFade = atLeft ? 'black 0%' : 'transparent 0%, black 14px';
    const rightFade = atRight ? 'black 100%' : 'black calc(100% - 14px), transparent 100%';
    const mask = `linear-gradient(to right, ${leftFade}, ${rightFade})`;
    nav.style.maskImage = mask;
    nav.style.webkitMaskImage = mask;
  };
  if (nav) {
    nav.addEventListener('scroll', updateTocCues, { passive: true });
    window.addEventListener('resize', updateTocCues);
    cueLeft?.addEventListener('click', () => nav.scrollBy({ left: -140, behavior: 'smooth' }));
    cueRight?.addEventListener('click', () => nav.scrollBy({ left: 140, behavior: 'smooth' }));
    requestAnimationFrame(updateTocCues);
  }

  const links = Array.from(toc.querySelectorAll('.toc-link[data-toc-target]'));
  const targets = links
    .map((l) => document.getElementById(l.dataset.tocTarget))
    .filter(Boolean);
  if (!targets.length) return;

  const setActive = (id) => {
    links.forEach((l) => l.classList.toggle('active', l.dataset.tocTarget === id));
  };

  links.forEach((l) => {
    l.addEventListener('click', () => setActive(l.dataset.tocTarget));
  });

  if (typeof IntersectionObserver !== 'undefined') {
    const obs = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) {
          setActive(e.target.id);
          break;
        }
      }
    }, { rootMargin: '-84px 0px -65% 0px', threshold: 0 });
    targets.forEach((t) => obs.observe(t));
  }
}

// 5b. Account Menu Popover
function initAccountMenu() {
  const btn = document.getElementById('account-menu-btn');
  const popover = document.getElementById('account-popover');
  if (!btn || !popover || btn.dataset.bound) return;
  btn.dataset.bound = '1';

  const closeMenu = () => {
    popover.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
  };

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const willOpen = popover.hidden;
    popover.hidden = !willOpen;
    btn.setAttribute('aria-expanded', String(willOpen));
    if (willOpen) {
      animate(
        popover,
        [
          { opacity: 0, transform: 'translate3d(0, -6px, 0) scale(0.96)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 320, easing: SPRING.pop },
      );
    }
  });

  document.addEventListener('click', (e) => {
    if (!popover.hidden && !e.target.closest('#account-menu')) closeMenu();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !popover.hidden) closeMenu();
  });
}

function setupAll() {
  installMotion();
  initThemeController();
  initCommandPalette();
  initAccountMenu();
  initMobileMore();
  initShellGlass();
  initClaimsControls();
  initHandoverToc();
  initDrawerInteractions();
  scrollCitedToCenter();
  initKeyboardTriage();
}

// Globals for inline handlers
window.closeDrawer = closeDrawer;
window.initDrawerInteractions = initDrawerInteractions;
window.scrollCitedToCenter = scrollCitedToCenter;

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', setupAll);
} else {
  setupAll();
}
window.addEventListener('load', () => {
  scheduleBackdropSync();
  scrollCitedToCenter();
});

// HTMX Lifecycle: tear down glass filters/observers before swaps, re-create after swaps
document.addEventListener('htmx:beforeSwap', (e) => {
  const target = e.detail?.target;
  if (!target) return;
  if (target.id === 'drawer-slot' || target.id === 'drawer') {
    destroyScope('drawer');
  }
});

document.addEventListener('htmx:afterSwap', (e) => {
  const target = e.detail?.target;
  if (target && (target.id === 'ledger-content' || target.closest('#ledger-content'))) {
    updateBasisCountsFromLedger();
    // Reset basis filter to All when server returns filtered slice
    const allBtn = document.querySelector('#basis-filter-bar .basis-btn[data-basis="all"]');
    if (allBtn && !allBtn.classList.contains('active')) {
      allBtn.click();
    }
  }
  setTimeout(() => {
    initDrawerInteractions();
    scrollCitedToCenter();
    scheduleBackdropSync();
  }, 20);
});
