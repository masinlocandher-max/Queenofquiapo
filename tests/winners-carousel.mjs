import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../public/winners/gallery.js', import.meta.url), 'utf8');

function setup(reduced = false) {
  let now = 0;
  let sequence = 0;
  const pending = new Map();
  function schedule(action, delay) {
    const id = ++sequence;
    pending.set(id, [now + delay, action]);
    return id;
  }
  function advance(ms) {
    const end = now + ms;
    while (pending.size) {
      const [id, [due, action]] = [...pending].sort((a, b) => a[1][0] - b[1][0])[0];
      if (due > end) break;
      now = due;
      pending.delete(id);
      action();
    }
    now = end;
  }
  function element(extra = {}) {
    const listeners = new Map();
    const attributes = new Map();
    return {
      hidden: true,
      textContent: '',
      addEventListener(name, handler) { listeners.set(name, handler); },
      emit(name, event = {}) { listeners.get(name)?.({target: this, ...event}); },
      setAttribute(name, value) { attributes.set(name, value); },
      removeAttribute(name) { attributes.delete(name); },
      hasAttribute(name) { return attributes.has(name); },
      ...extra,
    };
  }
  const entries = [[2011, 'Boom Reyes Penaflor'], [2012, 'Ivy Mei'], [2020, 'Cassey Paculan'], [2024, 'Yeng Lavitoria'], [2025, 'RB Jean Buhain'], [2026, 'ML Tucay']];
  const slide = ([year, name]) => element({
    querySelector: key => ({textContent: key === 'time' ? String(year) : name}),
    cloneNode: () => slide([year, name]),
    getBoundingClientRect() {
      return {left: 400 + track.children.indexOf(this) * 330 - track.scrollLeft, width: 320};
    },
  });
  const originals = entries.map(slide);
  const track = element({
    children: [...originals],
    scrollLeft: 0,
    clientWidth: 900,
    getBoundingClientRect: () => ({left: 110, width: 900}),
    prepend(...nodes) { this.children.unshift(...nodes); },
    append(...nodes) { this.children.push(...nodes); },
    scrollTo({left, behavior}) {
      this.scrollLeft = left;
      this.lastBehavior = behavior;
      this.emit('scroll');
    },
  });
  const years = entries.map((_, index) => element({
    dataset: {winnersYear: String(index + 1)},
    getBoundingClientRect: () => ({left: 75 + index * 44, width: 44}),
    closest() { return this; },
  }));
  const timeline = element({
    querySelectorAll: () => years,
    getBoundingClientRect: () => ({left: 72, width: 264}),
    scrollLeft: 0,
    scrollTo({left}) { this.scrollLeft = left; },
  });
  const status = element();
  const playback = element();
  const watermark = element();
  const previous = element();
  const next = element();
  const controls = element();
  const unique = new Map([
    ['#winners-track', track], ['.winners-years', timeline], ['.winners-controls', controls],
    ['[data-winners-status]', status], ['[data-winners-playback]', playback],
    ['[data-winners-watermark]', watermark], ['[data-winners-prev]', previous], ['[data-winners-next]', next],
  ]);
  const gallery = element({
    querySelector: key => unique.get(key),
    contains: node => [...unique.values(), ...years].includes(node),
  });
  const document = element({querySelector: () => gallery, hidden: false, activeElement: null});
  const reduceMotion = element({matches: reduced});
  let observe;
  class IntersectionObserver {
    constructor(callback) { observe = ratio => callback([{isIntersecting: ratio > 0, intersectionRatio: ratio}]); }
    observe() {}
  }
  vm.runInNewContext(source, {
    document, window: {IntersectionObserver, addEventListener() {}}, IntersectionObserver,
    matchMedia: () => reduceMotion,
    Date: {now: () => now},
    setTimeout: schedule,
    clearTimeout: id => pending.delete(id),
    requestAnimationFrame: action => schedule(action, 16),
    cancelAnimationFrame: id => pending.delete(id),
    queueMicrotask: action => schedule(action, 0),
  });
  return {
    advance, controls, document, gallery, observe: ratio => observe(ratio), originals, playback,
    previous, next, reduceMotion, status, timeline, track, watermark, years,
    active: () => years.findIndex(year => year.hasAttribute('aria-current')),
    center: () => track.children.find(child => child.hasAttribute('data-in-focus')).getBoundingClientRect().left + 160,
  };
}

test('carousel starts with ML Tucay centered, slides left only while visible, and honors a lasting pause', () => {
  const c = setup();
  assert.equal(c.active(), 5);
  assert.equal(c.center(), 560);
  assert.equal(c.watermark.textContent, '2026');
  assert.equal(c.track.children.filter(slide => slide.hasAttribute('aria-hidden')).length, 4);
  c.advance(12000);
  assert.equal(c.active(), 5, 'does not rotate out of view');
  c.observe(.8);
  const oldPosition = c.track.scrollLeft;
  c.advance(5800);
  assert.equal(c.active(), 4);
  assert.ok(c.track.scrollLeft < oldPosition, 'automatically selects the portrait to the left');
  assert.equal(c.status.textContent, '', 'automatic movements do not announce to screen readers');
  c.document.activeElement = c.playback;
  c.gallery.emit('focusin');
  c.playback.emit('click');
  assert.equal(c.playback.textContent, 'Play slideshow');
  c.advance(22000);
  assert.equal(c.active(), 4);
  c.playback.emit('click');
  c.advance(5800);
  assert.equal(c.active(), 3, 'explicit Play works without moving keyboard focus off the button');
  assert.equal(c.document.activeElement, c.playback);
});

test('year jumps, keyboard, next/previous, and native scroll select the correct original without stealing focus', () => {
  const c = setup();
  c.advance(20);
  c.document.activeElement = c.years[1];
  c.timeline.emit('click', {target: c.years[1]});
  c.advance(20);
  assert.equal(c.active(), 1);
  assert.equal(c.center(), 560);
  assert.equal(c.status.textContent, 'Ivy Mei, 2012');
  assert.equal(c.document.activeElement, c.years[1]);
  c.document.activeElement = c.track;
  let prevented = false;
  c.track.emit('keydown', {key: 'Home', preventDefault() { prevented = true; }});
  c.advance(200);
  assert.equal(prevented, true);
  assert.equal(c.active(), 0);
  c.previous.emit('click');
  c.advance(210);
  assert.equal(c.active(), 5);
  assert.equal(c.track.children.find(child => child.hasAttribute('data-in-focus')), c.originals[5]);
  c.next.emit('click');
  c.advance(210);
  assert.equal(c.active(), 0);
  c.track.scrollLeft += 330;
  c.track.emit('scroll');
  c.advance(200);
  assert.equal(c.active(), 1, 'native horizontal scroll settles on the newly centered portrait');
  assert.equal(c.document.activeElement, c.track);
});

test('reduced motion prevents autoplay and still permits instant manual year selection', () => {
  const c = setup(true);
  c.observe(.8);
  assert.equal(c.playback.disabled, true);
  assert.match(c.playback.textContent, /reduced motion/);
  c.playback.emit('click');
  c.advance(22000);
  assert.equal(c.active(), 5);
  c.next.emit('click');
  c.advance(20);
  assert.equal(c.active(), 0);
  assert.notEqual(c.track.lastBehavior, 'smooth');
  c.reduceMotion.matches = false;
  c.reduceMotion.emit('change', {matches: false});
  c.advance(22000);
  assert.equal(c.active(), 0, 'changing the preference does not resume playback unasked');
});
