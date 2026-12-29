/* Horizontal image strip: lazy loading, prev/next bar, counter and lightbox. */
(() => {
  'use strict';

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const mediaOf = item => item.querySelector('img,video');
  const srcOf = el => el.dataset.stripSrc || el.getAttribute('src');

  function load(el) {
    if (!el || !el.dataset.stripSrc) return;
    if (el.tagName === 'IMG') el.loading = 'eager';
    else el.preload = 'metadata';
    el.src = el.dataset.stripSrc;
    delete el.dataset.stripSrc;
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
      '<div class="strip-lb-stage"><img alt="" draggable="false"><video controls playsinline hidden></video></div>' +
      '<div class="strip-bar">' +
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
    let strip = null, idx = 0;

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
      stage.querySelector('.strip-cap')?.remove();
      const cap = item.querySelector('.strip-cap');
      if (cap) stage.appendChild(cap.cloneNode(true));
      count.innerHTML = `<b>${idx + 1}</b> / ${items.length}`;
      prev.disabled = idx === 0;
      next.disabled = idx === items.length - 1;
      if (document.activeElement?.disabled) dlg.focus();
      [idx - 1, idx + 1].forEach(k => items[k] && load(mediaOf(items[k])));
    };

    prev.addEventListener('click', () => show(idx - 1));
    next.addEventListener('click', () => show(idx + 1));
    dlg.querySelector('.strip-lb-close').addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener('keydown', e => {
      if (e.key === 'ArrowLeft') { e.preventDefault(); show(idx - 1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); show(idx + 1); }
    });

    let x0 = null;
    stage.addEventListener('touchstart', e => { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
    stage.addEventListener('touchend', e => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0;
      x0 = null;
      if (Math.abs(dx) > 50) show(idx + (dx < 0 ? 1 : -1));
    }, { passive: true });

    dlg.addEventListener('close', () => {
      vid.pause();
      document.documentElement.classList.remove('strip-lock');
      strip.go(idx, true);
      strip.items[idx].focus({ preventScroll: true });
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

  /* ---------- one strip ---------- */
  function init(root) {
    const track = root.querySelector('.strip-track');
    const items = [...track.querySelectorAll('.strip-item')];
    const media = items.map(mediaOf);
    const prev = root.querySelector('[data-prev]');
    const next = root.querySelector('[data-next]');
    const curEl = root.querySelector('[data-cur]');
    let pending = null, pendingTimer = 0;

    const left = i => items[i].offsetLeft - items[0].offsetLeft;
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
        const l = left(i), iw = items[i].offsetWidth;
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
        const before = item.offsetWidth;
        const wasLeft = left(i) + before <= track.scrollLeft + 1;
        item.style.setProperty('--r', (w / h).toFixed(4));
        // Keep the visible items in place when an off-screen item to the left resizes.
        if (wasLeft) track.scrollLeft += item.offsetWidth - before;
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

    items.forEach((it, i) => it.addEventListener('click', e => {
      if (it.classList.contains('is-video')) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
      e.preventDefault();
      lightbox().open(strip, i);
    }));
    media.forEach(el => {
      if (el.tagName !== 'VIDEO') return;
      el.addEventListener('play', () => {
        media.forEach(other => { if (other !== el && other.tagName === 'VIDEO') other.pause(); });
      });
    });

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

  const boot = () => document.querySelectorAll('[data-strip]').forEach(init);
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', boot) : boot();
})();
