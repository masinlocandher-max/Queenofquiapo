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
  let selectedYear = -1;
  let rotationTimer;
  let onScreen = false;
  let hovered = false;
  let focused = false;
  let userPaused = reduceMotion.matches;
  let holdUntil = 0;
  let announceMove = true;
  const rotationDelay = 5500;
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
    if (logical !== selectedYear) {
      years[selectedYear]?.removeAttribute('aria-current');
      const selected = years[logical];
      selected.setAttribute('aria-current', 'true');
      watermark.textContent = year;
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
    timeline.scrollTo({left: timeline.scrollLeft + button.left + button.width / 2 - rail.left - rail.width / 2, behavior: 'instant'});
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
    centerYear();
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
      centerYear();
    }
    if (announceMove) say();
  };
  const go = (index, automatic = false) => {
    if (index < 0 || index >= slides.length) return;
    if (jumping) {
      requestAnimationFrame(() => go(index, automatic));
      return;
    }
    announceMove = !automatic;
    destination = index;
    track.scrollTo({left: offset(slides[index]), behavior: reduceMotion.matches ? 'instant' : 'smooth'});
    clearTimeout(settleTimer);
    settleTimer = setTimeout(settle, 170);
  };
  const canRotate = () => onScreen && !document.hidden && !hovered && !focused && !userPaused;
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
    playback.textContent = userPaused ? 'Play slideshow' : 'Pause slideshow';
    scheduleRotation();
  };

  gallery.setAttribute('data-enhanced', '');
  track.tabIndex = 0;
  gallery.querySelector('.winners-controls').hidden = false;
  watermark.hidden = false;
  jump(size);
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
  reduceMotion.addEventListener('change', event => {
    if (event.matches) userPaused = true;
    updatePlayback();
  });
  gallery.addEventListener('pointerenter', event => {
    if (event.pointerType !== 'mouse') return;
    hovered = true;
    scheduleRotation();
  });
  gallery.addEventListener('pointerleave', event => {
    if (event.pointerType !== 'mouse') return;
    hovered = false;
    scheduleRotation();
  });
  gallery.addEventListener('focusin', () => {
    focused = true;
    scheduleRotation();
  });
  gallery.addEventListener('focusout', () => queueMicrotask(() => {
    focused = gallery.contains(document.activeElement);
    scheduleRotation();
  }));
  playback.addEventListener('click', () => {
    userPaused = !userPaused;
    if (!userPaused) {
      focused = false;
      holdUntil = 0;
    }
    updatePlayback();
  });
  gallery.addEventListener('pointerdown', holdRotation, {passive: true});
  gallery.addEventListener('wheel', holdRotation, {passive: true});
  gallery.querySelector('[data-winners-prev]').addEventListener('click', () => {
    holdRotation();
    go(destination - 1);
  });
  gallery.querySelector('[data-winners-next]').addEventListener('click', () => {
    holdRotation();
    go(destination + 1);
  });
  timeline.addEventListener('click', event => {
    const button = event.target.closest('[data-winners-year]');
    if (!button) return;
    holdRotation();
    const index = Number(button.dataset.winnersYear);
    if (Math.abs(index - active) > 2) {
      jump(index);
      say();
    } else go(index);
  });
  track.addEventListener('click', event => {
    const index = slides.indexOf(event.target.closest('[data-winner-slide]'));
    if (index !== active) go(index);
  });
  track.addEventListener('keydown', event => {
    const index = {ArrowLeft: destination - 1, ArrowRight: destination + 1, Home: 1, End: size}[event.key];
    if (index === undefined) return;
    event.preventDefault();
    holdRotation();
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
