(() => {
  const gallery = document.querySelector('.winners-gallery');
  if (!gallery) return;

  const track = gallery.querySelector('#winners-track');
  const originals = Array.from(track.children);
  if (originals.length < 2) return;

  const timeline = gallery.querySelector('.winners-years');
  const years = Array.from(timeline.querySelectorAll('[data-winners-year]'));
  const watermark = gallery.querySelector('[data-winners-watermark]');
  const status = gallery.querySelector('[data-winners-status]');
  const playback = gallery.querySelector('[data-winners-playback]');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const size = originals.length;
  const cloneCount = 2;
  const wrapSlide = original => {
    const clone = original.cloneNode(true);
    clone.setAttribute('aria-hidden', 'true');
    return clone;
  };
  // A second copy on each end keeps both neighbors present while crossing the loop.
  const before = originals.slice(-cloneCount).map(wrapSlide);
  const after = originals.slice(0, cloneCount).map(wrapSlide);
  track.prepend(...before);
  track.append(...after);
  const slides = [...before, ...originals, ...after];

  const latest = cloneCount + size - 1;
  let active = latest;
  let destination = latest;
  let frame = 0;
  let settleTimer;
  let resizeFrame = 0;
  let repositionFrame = 0;
  let selectedYear = -1;
  let rotationTimer;
  let onScreen = false;
  let hovered = false;
  let userPaused = reduceMotion.matches;
  let explicitlyPlaying = false;
  let automaticMove = false;
  let holdUntil = 0;
  let announceMove = true;
  const rotationDelay = 5500;
  const logicalIndex = index => ((index - cloneCount) % size + size) % size;
  const realIndex = index => logicalIndex(index) + cloneCount;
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
    if (logical !== selectedYear) {
      years[selectedYear]?.removeAttribute('aria-current');
      const selected = years[logical];
      selected.setAttribute('aria-current', 'true');
      if (watermark) watermark.textContent = year;
      selectedYear = logical;
    }
  };
  const say = () => {
    const original = originals[logicalIndex(active)];
    const message = original.querySelector('strong').textContent + ', ' + original.querySelector('time').textContent;
    if (status.textContent !== message) status.textContent = message;
  };
  const centerYear = () => {
    const button = years[selectedYear].getBoundingClientRect();
    const rail = timeline.getBoundingClientRect();
    timeline.scrollTo({left: timeline.scrollLeft + button.left + button.width / 2 - rail.left - rail.width / 2, behavior: 'auto'});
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
    clearTimeout(settleTimer);
    cancelAnimationFrame(frame);
    frame = 0;
    cancelAnimationFrame(repositionFrame);
    track.setAttribute('data-repositioning', '');
    track.scrollLeft = offset(slides[index]);
    destination = index;
    focus(index);
    centerYear();
    repositionFrame = requestAnimationFrame(() => {
      repositionFrame = 0;
      track.removeAttribute('data-repositioning');
    });
  };
  const settle = () => {
    if (repositionFrame) return;
    clearTimeout(settleTimer);
    automaticMove = false;
    const index = nearest();
    if (index !== realIndex(index)) jump(realIndex(index));
    else {
      destination = index;
      focus(index);
      centerYear();
    }
    if (announceMove) say();
  };
  const go = (index, automatic = false) => {
    if (!Number.isInteger(index)) return;
    if (index < 0 || index >= slides.length) index = realIndex(index);
    if (repositionFrame) {
      requestAnimationFrame(() => go(index, automatic));
      return;
    }
    if (automatic && !canRotate()) return;
    automaticMove = automatic;
    announceMove = !automatic;
    if (reduceMotion.matches || Math.abs(index - active) > 2) {
      jump(realIndex(index));
      if (announceMove) say();
      return;
    }
    destination = index;
    track.scrollTo({left: offset(slides[index]), behavior: 'smooth'});
    clearTimeout(settleTimer);
    settleTimer = setTimeout(settle, 170);
  };
  const canRotate = () => {
    const target = document.activeElement;
    const focused = gallery.contains(target) && !(target === playback && explicitlyPlaying);
    return onScreen && !document.hidden && !hovered && !focused && !userPaused && !reduceMotion.matches;
  };
  const scheduleRotation = () => {
    clearTimeout(rotationTimer);
    if (!canRotate()) return;
    rotationTimer = setTimeout(() => {
      if (!canRotate()) return;
      go(destination - 1, true);
      scheduleRotation();
    }, Math.max(rotationDelay, holdUntil - Date.now()));
  };
  const holdRotation = () => {
    announceMove = true;
    holdUntil = Date.now() + 8500;
    scheduleRotation();
  };
  const updatePlayback = () => {
    playback.disabled = reduceMotion.matches;
    playback.textContent = reduceMotion.matches ? 'Slideshow off (reduced motion)' : userPaused ? 'Play slideshow' : 'Pause slideshow';
    if ((userPaused || reduceMotion.matches) && automaticMove) {
      automaticMove = false;
      jump(realIndex(nearest()));
    }
    scheduleRotation();
  };

  gallery.setAttribute('data-enhanced', '');
  track.tabIndex = 0;
  gallery.querySelector('.winners-controls').hidden = false;
  if (watermark) watermark.hidden = false;
  jump(latest);
  updatePlayback();
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting && entry.intersectionRatio >= 0.42;
      scheduleRotation();
    }, {threshold: [0, 0.42]}).observe(track);
  } else {
    onScreen = true;
    scheduleRotation();
  }
  document.addEventListener('visibilitychange', scheduleRotation);
  const motionChanged = event => {
    if (event.matches) {
      userPaused = true;
      explicitlyPlaying = false;
    }
    updatePlayback();
  };
  if (reduceMotion.addEventListener) reduceMotion.addEventListener('change', motionChanged);
  else reduceMotion.addListener(motionChanged);
  track.addEventListener('pointerenter', event => {
    if (event.pointerType !== 'mouse') return;
    hovered = true;
    scheduleRotation();
  });
  track.addEventListener('pointerleave', event => {
    if (event.pointerType !== 'mouse') return;
    hovered = false;
    scheduleRotation();
  });
  gallery.addEventListener('focusin', scheduleRotation);
  gallery.addEventListener('focusout', () => queueMicrotask(scheduleRotation));
  playback.addEventListener('click', () => {
    if (reduceMotion.matches) return;
    userPaused = !userPaused;
    explicitlyPlaying = !userPaused;
    if (explicitlyPlaying) holdUntil = 0;
    updatePlayback();
  });
  gallery.addEventListener('pointerdown', holdRotation, {passive: true});
  gallery.addEventListener('wheel', holdRotation, {passive: true});
  gallery.querySelector('[data-winners-prev]')?.addEventListener('click', () => {
    holdRotation();
    go(destination - 1);
  });
  gallery.querySelector('[data-winners-next]')?.addEventListener('click', () => {
    holdRotation();
    go(destination + 1);
  });
  timeline.addEventListener('click', event => {
    const button = event.target.closest('[data-winners-year]');
    if (!button) return;
    holdRotation();
    go(Number(button.dataset.winnersYear) + cloneCount - 1);
  });
  track.addEventListener('click', event => {
    const index = slides.indexOf(event.target.closest('[data-winner-slide]'));
    if (index >= 0 && index !== active) {
      holdRotation();
      go(index);
    }
  });
  track.addEventListener('keydown', event => {
    const index = {ArrowLeft: destination - 1, ArrowRight: destination + 1, Home: cloneCount, End: latest}[event.key];
    if (!Number.isInteger(index)) return;
    event.preventDefault();
    holdRotation();
    go(index);
  });
  track.addEventListener('scroll', () => {
    if (repositionFrame) return;
    if (!frame) frame = requestAnimationFrame(() => {
      frame = 0;
      const index = nearest();
      if (index !== active) focus(index);
    });
    clearTimeout(settleTimer);
    settleTimer = setTimeout(settle, 170);
  }, {passive: true});
  if ('onscrollend' in track) track.addEventListener('scrollend', settle);
  const onResize = () => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => jump(realIndex(destination)));
  };
  if ('ResizeObserver' in window) new ResizeObserver(onResize).observe(track);
  else window.addEventListener('resize', onResize);
})();
