/* Horizontal image strip: lazy loading, prev/next bar, counter and lightbox. */
(() => {
  'use strict';

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const mediaOf = item => item.querySelector('img,video');
  const srcOf = el => el.dataset.stripSrc || el.getAttribute('src');
  const CHROME = 14;
  const GAP = 14;
  const MIN_ROW = 150;

  function load(el) {
    if (!el || !el.dataset.stripSrc) return;
    if (el.tagName === 'IMG') el.loading = 'eager';
    else el.preload = 'metadata';
    el.src = el.dataset.stripSrc;
    delete el.dataset.stripSrc;
  }

  function ratioOf(item) {
    const el = mediaOf(item);
    const w = el && (el.videoWidth || el.naturalWidth);
    const h = el && (el.videoHeight || el.naturalHeight);
    if (w && h) return w / h;
    const cached = parseFloat(item.style.getPropertyValue('--r'));
    return cached > 0 ? cached : 0.75;
  }

  /* ---------- shared lightbox ---------- */
  let lb = null;

  function lightbox() {
    if (lb) return lb;
    const dlg = document.createElement('dialog');
    dlg.className = 'strip-lb';
    dlg.tabIndex = -1;
    dlg.setAttribute('aria-label', '图片预览');
    dlg.innerHTML =
      '<button type="button" class="strip-btn strip-lb-close" aria-label="关闭">✕</button>' +
      '<div class="strip-lb-body">' +
      '<div class="strip-lb-stage"><img alt="" draggable="false"><video controls playsinline hidden></video></div>' +
      '<span class="strip-lb-cap" hidden></span>' +
      '</div>' +
      '<div class="strip-nav">' +
      '<button type="button" class="strip-btn" data-prev aria-label="上一张">◀</button>' +
      '<span class="strip-count" aria-live="polite"></span>' +
      '<button type="button" class="strip-btn" data-next aria-label="下一张">▶</button>' +
      '</div>';
    document.body.appendChild(dlg);

    const stage = dlg.querySelector('.strip-lb-stage');
    const img = stage.querySelector('img');
    const vid = stage.querySelector('video');
    const prev = dlg.querySelector('[data-prev]');
    const next = dlg.querySelector('[data-next]');
    const count = dlg.querySelector('.strip-count');
    const lbCap = dlg.querySelector('.strip-lb-cap');
    let strip = null, idx = 0;

    const fitCap = () => {
      const media = img.hidden ? vid : img;
      const w = media.getBoundingClientRect().width;
      lbCap.style.maxWidth = w > 40 ? `${Math.round(w + 14)}px` : '';
    };
    img.addEventListener('load', fitCap);
    vid.addEventListener('loadedmetadata', fitCap);
    addEventListener('resize', () => { if (dlg.open) fitCap(); });

    const captionOf = item => {
      const cap = item.querySelector('.strip-cap');
      if (cap) return cap.textContent.trim();
      const figcap = item.closest('figure')?.querySelector('figcaption')?.textContent.trim() || '';
      const note = figcap.replace(/^FIG\.\d+\s*·\s*/, '');
      return note && note !== figcap ? note : '';
    };

    const show = i => {
      const items = strip.items;
      idx = Math.max(0, Math.min(items.length - 1, i));
      const item = items[idx];
      const thumb = mediaOf(item);
      load(thumb);
      vid.pause();
      if (thumb.tagName === 'VIDEO') {
        img.hidden = true;
        vid.hidden = false;
        vid.src = srcOf(thumb);
      } else {
        vid.hidden = true;
        vid.removeAttribute('src');
        img.hidden = false;
        img.src = srcOf(thumb);
        img.alt = thumb.alt;
      }
      const note = captionOf(item);
      lbCap.textContent = note;
      lbCap.hidden = !note;
      lbCap.style.maxWidth = '';
      dlg.classList.toggle('has-cap', !!note);
      fitCap();
      requestAnimationFrame(fitCap);
      const many = items.length > 1;
      dlg.classList.toggle('is-single', !many);
      count.innerHTML = many ? `<b>${idx + 1}</b> / ${items.length}` : '';
      prev.disabled = !many || idx === 0;
      next.disabled = !many || idx === items.length - 1;
      if (document.activeElement?.disabled) dlg.focus();
      if (many) [idx - 1, idx + 1].forEach(k => items[k] && load(mediaOf(items[k])));
    };

    prev.addEventListener('click', () => show(idx - 1));
    next.addEventListener('click', () => show(idx + 1));
    dlg.querySelector('.strip-lb-close').addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener('keydown', e => {
      if (!strip || strip.items.length < 2) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); show(idx - 1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); show(idx + 1); }
    });

    let x0 = null;
    stage.addEventListener('touchstart', e => { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
    stage.addEventListener('touchend', e => {
      if (x0 === null || !strip || strip.items.length < 2) return;
      const dx = e.changedTouches[0].clientX - x0;
      x0 = null;
      if (Math.abs(dx) > 50) show(idx + (dx < 0 ? 1 : -1));
    }, { passive: true });

    dlg.addEventListener('close', () => {
      vid.pause();
      document.documentElement.classList.remove('strip-lock');
      if (!strip) return;
      strip.go?.(idx, true);
      strip.items[idx]?.focus({ preventScroll: true });
    });

    lb = {
      open(s, i) {
        strip = s;
        show(i);
        document.documentElement.classList.add('strip-lock');
        dlg.showModal();
      },
    };
    return lb;
  }

  function bindOpen(items, gallery) {
    items.forEach((it, i) => it.addEventListener('click', e => {
      if (it.classList.contains('is-video')) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
      e.preventDefault();
      lightbox().open(gallery, i);
    }));
  }

  function watchMedia(items, onFit) {
    items.forEach(item => {
      const el = mediaOf(item);
      const fit = () => {
        const w = el.videoWidth || el.naturalWidth;
        const h = el.videoHeight || el.naturalHeight;
        if (!w || !h) return;
        item.style.setProperty('--r', (w / h).toFixed(4));
        onFit(item);
      };
      if (el.tagName === 'VIDEO') {
        el.addEventListener('loadedmetadata', fit);
        if (el.videoWidth) fit();
      } else {
        el.addEventListener('load', fit);
        if (el.complete && el.naturalWidth) fit();
      }
    });
  }

  function pauseOthers(media) {
    media.forEach(el => {
      if (el.tagName !== 'VIDEO') return;
      el.addEventListener('play', () => {
        media.forEach(other => { if (other !== el && other.tagName === 'VIDEO') other.pause(); });
      });
    });
  }

  /* ---------- 1–4 image tiles ---------- */
  function initTiles(root) {
    const track = root.querySelector('.strip-track');
    const items = [...track.querySelectorAll('.strip-item')];
    const media = items.map(mediaOf);
    const gallery = { items };

    const stripH = () => parseFloat(getComputedStyle(root).getPropertyValue('--strip-h')) || 320;

    const rowHeight = (idxs, avail) => {
      const sumR = idxs.reduce((s, i) => s + ratioOf(items[i]), 0);
      return (avail - GAP * (idxs.length - 1) - CHROME * idxs.length) / sumR;
    };

    const plan = avail => {
      const n = items.length;
      const all = items.map((_, i) => i);
      if (n <= 1) return [all];
      if (n === 2) return rowHeight(all, avail) < MIN_ROW ? [[0], [1]] : [all];
      if (n === 3) {
        if (avail >= 560 && rowHeight(all, avail) >= MIN_ROW) return [all];
        if (rowHeight([0, 1], avail) >= MIN_ROW) return [[0, 1], [2]];
        return [[0], [1], [2]];
      }
      if (rowHeight([0, 1], avail) >= 140 && rowHeight([2, 3], avail) >= 140) return [[0, 1], [2, 3]];
      return [[0], [1], [2], [3]];
    };

    const layout = () => {
      const cs = getComputedStyle(track);
      const avail = track.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      if (avail <= 0) return;
      const maxMulti = Math.round(stripH() * 1.35);
      const maxSingle = stripH();
      plan(avail).forEach(idxs => {
        const single = idxs.length === 1;
        const natural = single
          ? (avail - CHROME) / ratioOf(items[idxs[0]])
          : rowHeight(idxs, avail);
        const imgH = Math.min(natural, single ? maxSingle : maxMulti);
        const fill = !single && imgH === natural;
        let used = 0;
        idxs.forEach((i, j) => {
          const last = j === idxs.length - 1;
          const raw = imgH * ratioOf(items[i]) + CHROME;
          const width = fill && last ? avail - used - GAP * (idxs.length - 1) : raw;
          const w = `${Math.max(CHROME + 1, width)}px`;
          items[i].style.width = w;
          items[i].style.height = `${imgH + CHROME}px`;
          const fig = items[i].closest('.strip-fig');
          if (fig) fig.style.width = w;
          used += width;
        });
      });
      root.classList.add('is-laid');
    };

    watchMedia(items, layout);
    bindOpen(items, gallery);
    pauseOthers(media);
    new ResizeObserver(layout).observe(track);

    const outer = new IntersectionObserver(entries => {
      if (!entries.some(en => en.isIntersecting)) return;
      media.forEach(load);
      outer.disconnect();
    }, { rootMargin: '400px 0px' });
    outer.observe(root);
    layout();
  }

  /* ---------- one strip ---------- */
  function init(root) {
    if (root.classList.contains('is-tiles')) return initTiles(root);

    const track = root.querySelector('.strip-track');
    const items = [...track.querySelectorAll('.strip-item')];
    const media = items.map(mediaOf);
    const prev = root.querySelector('[data-prev]');
    const next = root.querySelector('[data-next]');
    const curEl = root.querySelector('[data-cur]');
    let pending = null, pendingTimer = 0;

    const box = i => items[i].closest('.strip-fig') || items[i];
    const left = i => box(i).offsetLeft - box(0).offsetLeft;
    const maxScroll = () => Math.max(0, track.scrollWidth - track.clientWidth);

    // Index of the item snapped to the left edge.
    const current = () => {
      const x = track.scrollLeft;
      let best = 0;
      for (let i = 1; i < items.length; i++) {
        if (Math.abs(left(i) - x) < Math.abs(left(best) - x)) best = i;
        else break;
      }
      return best;
    };

    const preload = i => {
      for (let k = Math.max(0, i - 1); k <= Math.min(items.length - 1, i + 2); k++) load(media[k]);
    };

    const update = () => {
      const x = track.scrollLeft, w = track.clientWidth, end = maxScroll();
      const first = current();
      let last = first;
      for (let i = first + 1; i < items.length; i++) {
        const l = left(i), iw = box(i).offsetWidth;
        if (x + w - l >= iw * 0.5) last = i; else break;
      }
      const atEnd = x >= end - 2;
      if (atEnd && end > 0) last = items.length - 1;
      curEl.textContent = last > first ? `${first + 1}–${last + 1}` : `${first + 1}`;
      prev.disabled = x <= 2;
      next.disabled = atEnd;
    };

    const go = (i, instant) => {
      i = Math.max(0, Math.min(items.length - 1, i));
      preload(i);
      pending = i;
      clearTimeout(pendingTimer);
      pendingTimer = setTimeout(() => { pending = null; }, 600);
      track.scrollTo({ left: Math.min(left(i), maxScroll()), behavior: instant || reduceMotion.matches ? 'auto' : 'smooth' });
    };

    // Move to the next snap point that is meaningfully away from the current position.
    const step = d => {
      const x = pending === null ? track.scrollLeft : Math.min(left(pending), maxScroll());
      const minGap = track.clientWidth * 0.15;
      if (d > 0) {
        const to = items.findIndex((_, i) => left(i) > x + minGap);
        go(to < 0 ? items.length - 1 : to);
      } else {
        let to = 0;
        for (let i = items.length - 1; i >= 0; i--) {
          if (left(i) < x - minGap) { to = i; break; }
        }
        go(to);
      }
    };

    const strip = { items, go };

    media.forEach((el, i) => {
      const fit = () => {
        const w = el.videoWidth || el.naturalWidth;
        const h = el.videoHeight || el.naturalHeight;
        if (!w || !h) return;
        const item = items[i];
        const before = box(i).offsetWidth;
        const wasLeft = left(i) + before <= track.scrollLeft + 1;
        item.style.setProperty('--r', (w / h).toFixed(4));
        // Keep the visible items in place when an off-screen item to the left resizes.
        if (wasLeft) track.scrollLeft += box(i).offsetWidth - before;
        update();
      };
      if (el.tagName === 'VIDEO') {
        el.addEventListener('loadedmetadata', fit);
        if (el.videoWidth) fit();
      } else {
        el.addEventListener('load', fit);
        if (el.complete && el.naturalWidth) fit();
      }
    });

    bindOpen(items, strip);
    pauseOthers(media);

    prev.addEventListener('click', () => step(-1));
    next.addEventListener('click', () => step(1));
    root.addEventListener('keydown', e => {
      if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    });

    let raf = 0;
    track.addEventListener('scroll', () => {
      if (raf) return;
      raf = requestAnimationFrame(() => { raf = 0; update(); });
    }, { passive: true });
    track.addEventListener('scrollend', () => { pending = null; update(); });
    new ResizeObserver(update).observe(track);

    // Only start loading once the strip itself is near the viewport.
    const inner = new IntersectionObserver(entries => {
      entries.forEach(en => {
        if (!en.isIntersecting) return;
        load(mediaOf(en.target));
        inner.unobserve(en.target);
      });
    }, { root: track, rootMargin: '0px 100%' });
    const outer = new IntersectionObserver(entries => {
      if (!entries.some(en => en.isIntersecting)) return;
      items.forEach(it => inner.observe(it));
      outer.disconnect();
    }, { rootMargin: '400px 0px' });
    outer.observe(root);

    update();
  }

  function initFigs() {
    document.querySelectorAll('a.fig-zoom').forEach(link => {
      const gallery = { items: [link] };
      bindOpen([link], gallery);
    });
  }

  const boot = () => {
    document.querySelectorAll('[data-strip]').forEach(init);
    initFigs();
  };
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', boot) : boot();
})();
