/* Queen of Quiapo: coded motion layer for the Beaded Terno design.
   Loaded synchronously in <head> so the first paint already knows motion is on (no flash).
   Progressive enhancement: every page is complete without it. Everything stops under
   prefers-reduced-motion, and canvas work pauses when the hero is off-screen or the tab is hidden. */
(() => {
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (reduced || !('IntersectionObserver' in window)) return;
  root.classList.add('motion');
  // Safety net: if anything below fails, never leave content hidden.
  const failsafe = setTimeout(() => root.classList.add('motion-settled'), 4000);

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const make = (tag, cls, parent, where = 'append') => {
    const el = document.createElement(tag);
    el.className = cls;
    el.setAttribute('aria-hidden', 'true');
    if (parent) parent[where](el);
    return el;
  };

  function boot() {
    const body = document.body;
    const header = document.querySelector('.site-header');
    const hero = document.querySelector('.home-hero--reigning');

    /* ---------- Gold scroll thread + header that settles on scroll ---------- */
    const thread = make('div', 'motion-thread', body);
    let queued = false, lastY = scrollY, travel = 0;
    // Phones: the stacked header hides while reading down and returns on any upward scroll.
    const compact = matchMedia('(max-width: 759px)');
    const onScroll = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        const max = root.scrollHeight - innerHeight;
        thread.style.transform = 'scaleX(' + (max > 0 ? scrollY / max : 0).toFixed(4) + ')';
        header?.classList.toggle('is-scrolled', scrollY > 24);
        if (header && compact.matches) {
          const dy = scrollY - lastY;
          travel = Math.sign(dy) === Math.sign(travel) ? travel + dy : dy;
          if (scrollY < header.offsetHeight + 20 || travel < -12) header.classList.remove('is-tucked');
          else if (travel > 24 && !header.contains(document.activeElement)) header.classList.add('is-tucked');
        } else header?.classList.remove('is-tucked');
        lastY = scrollY;
        if (hero) {
          const y = clamp(scrollY / hero.offsetHeight, 0, 1);
          hero.style.setProperty('--hero-scroll', y.toFixed(3));
        }
      });
    };
    addEventListener('scroll', onScroll, {passive: true});
    addEventListener('resize', onScroll, {passive: true});
    onScroll();

    /* ---------- Hero: split the theme into masked lines ---------- */
    const theme = hero?.querySelector('.home-theme');
    if (theme) {
      const em = theme.querySelector('em');
      const lead = [...theme.childNodes].filter(n => n !== em).map(n => n.textContent).join('').trim();
      theme.innerHTML = '';
      const line = (content, i) => {
        const mask = document.createElement('span');
        mask.className = 'line-mask';
        const inner = document.createElement('span');
        inner.className = 'line';
        inner.style.setProperty('--i', i);
        inner.append(content);
        mask.append(inner);
        return mask;
      };
      theme.append(line(lead + ' ', 0));
      if (em) { const e = document.createElement('em'); e.textContent = em.textContent; theme.append(line(e, 1)); }
    }

    /* ---------- Hero: chrome sheen across the wordmark ---------- */
    const brandTitle = hero?.querySelector('.home-brand-title');
    const logo = brandTitle?.querySelector('.home-logo');
    if (logo) {
      const sheen = make('span', 'logo-sheen', brandTitle);
      const fit = () => Object.assign(sheen.style, {
        left: logo.offsetLeft + 'px', top: logo.offsetTop + 'px',
        width: logo.offsetWidth + 'px', height: logo.offsetHeight + 'px'
      });
      fit();
      new ResizeObserver(fit).observe(logo);
    }

    /* ---------- Hero: gold dust, crystal glints and a soft spotlight ---------- */
    if (hero) heroCanvas(hero);

    /* ---------- Kinetic ribbon between the hero and the archive ---------- */
    if (hero) {
      const words = ['Faith', 'Tradition', 'Grace', 'Quiapo', 'Sisterhood', 'Devotion', 'Coronation 2027'];
      const ribbon = make('div', 'motion-ribbon', hero, 'after');
      const run = words.map(w => '<span>' + w + '</span><i></i>').join('');
      ribbon.innerHTML = '<div class="motion-ribbon__track">' + run + run + '</div>';
    }

    /* ---------- Scroll reveals ---------- */
    const groups = [
      ['.winners-head > *', 'rise'],
      ['.winners-years', 'fade'],
      ['.winners-playback', 'fade'],
      ['.past-queen-grid', 'rise'],
      ['.date-strip__item', 'rise'],
      ['.home-fabric-chapter .split > *', 'rise'],
      ['.steps li', 'slide'],
      ['.video-section, .video-player', 'rise'],
      ['.page-head > *, .subpage-hero > * > *, .story-heading > *', 'rise'],
      ['.story-part, .subpage-section', 'rise'],
      ['.site-footer__inner > *', 'fade']
    ];
    const seen = new Set();
    const targets = [];
    for (const [selector, kind] of groups) {
      let i = 0, parent = null;
      for (const el of document.querySelectorAll(selector)) {
        if (seen.has(el) || el.closest('.home-hero')) continue;
        seen.add(el);
        if (el.parentElement !== parent) { i = 0; parent = el.parentElement; }
        el.dataset.reveal = kind;
        el.style.setProperty('--d', Math.min(i++, 6) * 95 + 'ms');
        targets.push(el);
      }
    }
    const io = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target;
        el.classList.add('is-in');
        const day = el.querySelector?.('.date-strip__day');
        if (day) countUp(day);
        io.unobserve(el);
      }
    }, {rootMargin: '0px 0px -6% 0px', threshold: 0.1});
    targets.forEach(el => io.observe(el));

    /* ---------- Coronation countdown in the date strip ---------- */
    const coronation = document.querySelector('.date-strip__day[datetime="2027-01-06"]');
    if (coronation) countdown(coronation);

    /* ---------- Magnetic, light-catching buttons ---------- */
    if (fine) {
      for (const btn of document.querySelectorAll('.btn, .pearl')) {
        btn.classList.add('is-magnetic');
        btn.addEventListener('pointermove', e => {
          const b = btn.getBoundingClientRect();
          const x = e.clientX - b.left, y = e.clientY - b.top;
          btn.style.setProperty('--mx', ((x / b.width - .5) * 8).toFixed(1) + 'px');
          btn.style.setProperty('--my', ((y / b.height - .5) * 6).toFixed(1) + 'px');
          btn.style.setProperty('--gx', x.toFixed(0) + 'px');
          btn.style.setProperty('--gy', y.toFixed(0) + 'px');
        });
        btn.addEventListener('pointerleave', () => { btn.style.setProperty('--mx', '0px'); btn.style.setProperty('--my', '0px'); });
      }
    }

    clearTimeout(failsafe);
    requestAnimationFrame(() => root.classList.add('motion-ready'));
  }

  function countUp(el) {
    const text = el.firstChild;
    if (!text || text.nodeType !== 3) return;
    const final = text.nodeValue;
    const target = parseInt(final, 10);
    if (!Number.isFinite(target)) return;
    const start = performance.now(), dur = 1100;
    (function frame(now) {
      const t = clamp((now - start) / dur, 0, 1);
      text.nodeValue = String(Math.round(target * (1 - Math.pow(1 - t, 4)))).padStart(final.length, '0');
      if (t < 1) requestAnimationFrame(frame); else text.nodeValue = final;
    })(start);
  }

  // The coronation time is still to be announced, so this counts whole days to the date in Manila (UTC+8).
  function countdown(day) {
    const item = day.closest('.date-strip__item');
    const target = Date.parse('2027-01-06T00:00:00+08:00');
    const days = Math.ceil((target - Date.now()) / 864e5);
    if (!item || days < 1) return;
    const chip = document.createElement('span');
    chip.className = 'date-strip__countdown';
    chip.innerHTML = '<i aria-hidden="true"></i><b>' + days + '</b> ' + (days === 1 ? 'day' : 'days') + ' to go';
    item.append(chip);
  }

  function heroCanvas(hero) {
    const canvas = make('canvas', 'motion-dust', hero, 'prepend');
    const spot = make('div', 'motion-spot', hero, 'prepend');
    const ctx = canvas.getContext('2d');
    const portrait = hero.querySelector('.home-reign-portrait');
    const P = {x: 0, y: 0, tx: 0, ty: 0};
    let w = 0, h = 0, motes = [], glints = [], visible = true, last = performance.now(), nextGlint = 600;

    const mote = anywhere => ({
      x: Math.random() * w,
      y: anywhere ? Math.random() * h : h + 8,
      z: .25 + Math.random() * .75,
      vy: .1 + Math.random() * .28,
      sway: Math.random() * 6.28,
      r: .5 + Math.random() * 1.5,
      life: 0, max: 500 + Math.random() * 900,
      hue: 30 + Math.random() * 18
    });
    function size() {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      w = hero.clientWidth; h = hero.clientHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      motes = Array.from({length: Math.round(clamp(w * h / 14000, 24, 90))}, () => mote(true));
    }
    function glint(x, y, s, a) {
      ctx.save();
      ctx.translate(x, y);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 1.4);
      g.addColorStop(0, 'rgba(255,244,222,' + a * .55 + ')');
      g.addColorStop(1, 'rgba(255,214,170,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, s * 1.4, 0, 6.2832); ctx.fill();
      ctx.fillStyle = 'rgba(255,248,236,' + a + ')';
      ctx.beginPath();                                   // four-point crystal star
      ctx.moveTo(0, -s); ctx.quadraticCurveTo(0, 0, s, 0); ctx.quadraticCurveTo(0, 0, 0, s);
      ctx.quadraticCurveTo(0, 0, -s, 0); ctx.quadraticCurveTo(0, 0, 0, -s);
      ctx.fill();
      ctx.restore();
    }
    function draw(now) {
      requestAnimationFrame(draw);
      if (!visible || document.hidden) { last = now; return; }
      const dt = Math.min(now - last, 50) / 16.67; last = now;
      P.x = lerp(P.x, P.tx, .06); P.y = lerp(P.y, P.ty, .06);
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        m.life += dt; m.y -= m.vy * dt * m.z; m.sway += .012 * dt;
        const x = m.x + Math.sin(m.sway) * 8 + P.x * 22 * m.z, y = m.y + P.y * 14 * m.z;
        const a = Math.sin(Math.PI * clamp(m.life / m.max, 0, 1)) * (.18 + .42 * m.z);
        const r = m.r * (1 + m.z);
        const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3);
        g.addColorStop(0, 'hsla(' + m.hue + ',90%,82%,' + a + ')');
        g.addColorStop(1, 'hsla(' + m.hue + ',90%,70%,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(x, y, r * 3, 0, 6.2832); ctx.fill();
        if (m.life > m.max || m.y < -10) motes[i] = mote(false);
      }
      nextGlint -= dt * 16.67;
      if (nextGlint < 0) {
        glints.push({x: w * (.45 + Math.random() * .53), y: h * (.08 + Math.random() * .8), s: 4 + Math.random() * 7, t: 0, max: 50 + Math.random() * 40});
        nextGlint = 380 + Math.random() * 900;
      }
      glints = glints.filter(g => {
        g.t += dt;
        const k = Math.sin(Math.PI * clamp(g.t / g.max, 0, 1));
        glint(g.x + P.x * 10, g.y + P.y * 8, g.s * (.6 + .4 * k), k * .9);
        return g.t < g.max;
      });
      ctx.globalCompositeOperation = 'source-over';
      if (portrait && fine) {
        portrait.style.setProperty('--px', (P.x * 10).toFixed(2) + 'px');
        portrait.style.setProperty('--py', (P.y * 6).toFixed(2) + 'px');
        portrait.style.setProperty('--rx', (-P.y * 2.4).toFixed(2) + 'deg');
        portrait.style.setProperty('--ry', (P.x * 3.2).toFixed(2) + 'deg');
      }
    }
    size();
    new ResizeObserver(size).observe(hero);
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(hero);
    requestAnimationFrame(draw);
    if (fine) {
      hero.addEventListener('pointermove', e => {
        const b = hero.getBoundingClientRect();
        const nx = (e.clientX - b.left) / b.width, ny = (e.clientY - b.top) / b.height;
        P.tx = nx * 2 - 1; P.ty = ny * 2 - 1;
        hero.style.setProperty('--sx', (nx * 100).toFixed(1) + '%');
        hero.style.setProperty('--sy', (ny * 100).toFixed(1) + '%');
        hero.classList.add('is-pointing');
      });
      hero.addEventListener('pointerleave', () => { P.tx = P.ty = 0; hero.classList.remove('is-pointing'); });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
