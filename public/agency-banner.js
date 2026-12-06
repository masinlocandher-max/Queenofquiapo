// Pause control for the moving agency banner (WCAG 2.2.2: moving content can be paused).
(() => {
  const banner = document.querySelector('[data-agency-banner]');
  const button = banner?.querySelector('[data-agency-pause]');
  if (!banner || !button) return;
  const pause = '<path d="M5 3.5v9M11 3.5v9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>';
  const play = '<path d="M5.5 3.5v9l7-4.5z" fill="currentColor"/>';
  button.addEventListener('click', () => {
    const paused = !banner.hasAttribute('data-paused');
    banner.toggleAttribute('data-paused', paused);
    button.setAttribute('aria-pressed', String(paused));
    button.setAttribute('aria-label', paused ? 'Play the moving banner' : 'Pause the moving banner');
    button.querySelector('svg').innerHTML = paused ? play : pause;
  });
  banner.setAttribute('data-ready', '');
})();
