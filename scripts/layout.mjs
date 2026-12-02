// One header, menu and footer for every public page. Pages carry <!-- site:header --> and <!-- site:footer -->
// markers; the build fills them in and marks the current page, so navigation can never drift between pages.
//
// This release is application-only: voting, candidates, results and packages are deliberately absent from navigation.
export const CONTACT_EMAIL = 'queenofquiapo@gmail.com';
const NAV = [['/', 'Home'], ['/#past-winners', 'Past Winners'], ['/schedule/', 'Screening schedule'], ['/apply/status/', 'Check status'], ['/apply/', 'Application']];

function current(route, href) {
  if (href === '/') return route === '/';
  if (href === '/apply/') return route === '/apply/';
  return route.startsWith(href);
}
const links = (route, menu = false) => NAV.map(([href, label]) => `<a href="${href}"${current(route, href) ? ' aria-current="page"' : ''}${menu && href.startsWith('/#') ? ' data-close' : ''}>${label}</a>`).join('');

export function header(route) {
  return `<a class="skip" href="#content">Skip to content</a>
<header class="site-header"><div class="site-header__inner">
  <a class="brand" href="/" aria-label="Queen of Quiapo, home"><img src="/assets/icon.png" alt="" width="36" height="36"><span class="brand__name">Queen of Quiapo<small>2027 · Quiapo, Manila</small></span></a>
  <nav class="site-nav" aria-label="Main">${links(route)}</nav>
  <button class="menu-button" type="button" aria-haspopup="dialog" aria-controls="menu-dialog" data-open="menu-dialog"><span class="menu-button__icon" aria-hidden="true"></span>Menu</button>
</div></header>`;
}

export function footer(route) {
  return `<footer class="site-footer"><div class="site-footer__inner">
  <div class="site-footer__brand"><img src="/assets/icon.png" alt="" width="40" height="40"><p><strong>Queen of Quiapo 2027</strong><br>A Tribute to Faith, Tradition, and Grace</p></div>
  <nav class="site-footer__nav" aria-label="Footer">${links(route)}</nav>
  <div class="site-footer__contact"><p><a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a><br>Barangay 306, Quiapo, Manila</p>
    <p class="site-footer__legal"><a href="/privacy/">Privacy Notice</a> · <a href="/terms/">Terms</a> · Managed by FMB&amp;CO.</p></div>
</div></footer>
<dialog id="menu-dialog" class="menu-dialog" aria-label="Main menu">
  <div class="menu-dialog__top"><span>Queen of Quiapo</span><button class="menu-dialog__close" type="button" data-close aria-label="Close menu">Close</button></div>
  <nav aria-label="Main">${links(route, true)}</nav>
  <p class="menu-dialog__contact"><a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a></p>
</dialog>`;
}

// Applies the shared layout to one page. Returns the page unchanged if it does not use the markers.
export function applyLayout(route, html) {
  if (!html.includes('<!-- site:header -->')) return html;
  if (!html.includes('<!-- site:footer -->')) throw Error(route + ' has a site header marker but no footer marker');
  return html.replace('<!-- site:header -->', header(route)).replace('<!-- site:footer -->', footer(route));
}
