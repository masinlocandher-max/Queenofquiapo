(() => {
  const gallery = document.querySelector('.winners-gallery');
  if (!gallery) return;

  const track = gallery.querySelector('#winners-track');
  const originals = Array.from(track.children);
  if (originals.length < 2) return;

  const count = gallery.querySelector('[data-winners-count]');
  const status = gallery.querySelector('[data-winners-status]');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const size = originals.length;
  const wrapSlide = original => {
    const clone = original.cloneNode(true);
    clone.setAttribute('aria-hidden', 'true');
    return clone;
  };
  const before = wrapSlide(originals[size - 1]);
  const after = wrapSlide(originals[0]);
  track.prepend(before);
  track.append(after);
  const slides = [before, ...originals, after];

  let active = size;
  let destination = size;
  let frame = 0;
  let settleTimer;
  let resizeFrame = 0;
  let jumping = false;
  const logicalIndex = index => (index + size - 1) % size;
  const offset = slide => {
    const card = slide.getBoundingClientRect();
    const viewport = track.getBoundingClientRect();
    return track.scrollLeft + card.left + card.width / 2 - viewport.left - track.clientWidth / 2;
  };
  const focus = index => {
    slides[active].removeAttribute('data-in-focus');
    active = index;
    slides[active].setAttribute('data-in-focus', '');
    const logical = logicalIndex(active);
    const year = originals[logical].querySelector('time').textContent;
    count.textContent = year + ' · ' + (logical + 1) + ' of ' + size;
  };
  const say = () => {
    const original = originals[logicalIndex(active)];
    const message = original.querySelector('strong').textContent + ', ' + original.querySelector('time').textContent;
    if (status.textContent !== message) status.textContent = message;
  };
  const nearest = () => {
    let index = 0;
    let distance = Infinity;
    for (const [i, slide] of slides.entries()) {
      const delta = Math.abs(offset(slide) - track.scrollLeft);
      if (delta < distance) {
        distance = delta;
        index = i;
      }
    }
    return index;
  };
  const jump = index => {
    jumping = true;
    track.setAttribute('data-repositioning', '');
    track.scrollLeft = offset(slides[index]);
    destination = index;
    focus(index);
    requestAnimationFrame(() => {
      track.removeAttribute('data-repositioning');
      jumping = false;
    });
  };
  const settle = () => {
    if (jumping) return;
    clearTimeout(settleTimer);
    const index = nearest();
    if (index === 0 || index === size + 1) jump(logicalIndex(index) + 1);
    else {
      destination = index;
      focus(index);
    }
    say();
  };
  const go = index => {
    if (index < 0 || index >= slides.length) return;
    if (jumping) {
      requestAnimationFrame(() => go(index));
      return;
    }
    destination = index;
    track.scrollTo({left: offset(slides[index]), behavior: reduceMotion.matches ? 'instant' : 'smooth'});
    clearTimeout(settleTimer);
    settleTimer = setTimeout(settle, 170);
  };

  gallery.setAttribute('data-enhanced', '');
  track.tabIndex = 0;
  gallery.querySelector('.winners-controls').hidden = false;
  jump(size);
  // A high-priority first portrait keeps the current titleholder visible on mobile.
  const firstPortrait = originals[size - 1].querySelector('img');
  firstPortrait.loading = 'eager';
  firstPortrait.fetchPriority = 'high';
  gallery.querySelector('[data-winners-prev]').addEventListener('click', () => go(destination - 1));
  gallery.querySelector('[data-winners-next]').addEventListener('click', () => go(destination + 1));
  track.addEventListener('click', event => {
    const index = slides.indexOf(event.target.closest('[data-winner-slide]'));
    if (index !== active) go(index);
  });
  track.addEventListener('keydown', event => {
    const index = {ArrowLeft: destination - 1, ArrowRight: destination + 1, Home: 1, End: size}[event.key];
    if (index === undefined) return;
    event.preventDefault();
    go(index);
  });
  track.addEventListener('scroll', () => {
    if (jumping) return;
    if (!frame) frame = requestAnimationFrame(() => {
      frame = 0;
      const index = nearest();
      if (index !== active) focus(index);
    });
    clearTimeout(settleTimer);
    settleTimer = setTimeout(settle, 170);
  }, {passive: true});
  if ('onscrollend' in track) track.addEventListener('scrollend', settle);
  new ResizeObserver(() => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => jump(logicalIndex(active) + 1));
  }).observe(track);
})();
