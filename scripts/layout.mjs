// One header and footer for every main public page. Pages carry <!-- site:header --> and <!-- site:footer -->
// markers; the build fills them in and marks the current page, so navigation can never drift between pages.
//
// Public navigation showcases the pageant. Existing receipts can still link directly to status and withdrawal.
import {prismaticEmblem} from './brand-lockup.mjs';

export const CONTACT_EMAIL = 'queenofquiapo@gmail.com';
const NAV = [['/', 'Home'], ['/#past-winners', 'Past Winners'], ['/schedule/', 'Event Schedule'], ['/alexis-custodio/', 'Alexis Custodio']];

function current(route, href) {
  if (href === '/') return route === '/';
  return route.startsWith(href);
}
const links = route => NAV.map(([href, label]) => `<a href="${href}"${current(route, href) ? ' aria-current="page"' : ''}>${label}</a>`).join('');

export function header(route) {
  return `<a class="skip" href="#content">Skip to content</a>
<header class="site-header"><div class="site-header__inner">
  <a class="brand" href="/" aria-label="Queen of Quiapo, home">${prismaticEmblem('header')}<span class="brand__name">Queen of Quiapo<small>Formerly Miss Gay Quiapo</small></span></a>
  <nav class="site-nav" aria-label="Main">${links(route)}</nav>
</div></header>`;
}

export function footer(route) {
  return `<footer class="site-footer"><div class="site-footer__inner">
  <div class="site-footer__brand">${prismaticEmblem('footer')}<div><a class="site-footer__name" href="/">Queen of Quiapo 2027</a><p>A Tribute to Faith, Tradition, and Grace</p></div></div>
  <div class="site-footer__explore"><p class="site-footer__label">Explore</p><nav class="site-footer__nav" aria-label="Footer">${links(route)}</nav></div>
  <div class="site-footer__contact"><p class="site-footer__label">Contact</p><address><a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a><p>Barangay 306, Quiapo, Manila</p></address></div>
  <div class="site-footer__meta"><nav class="site-footer__legal" aria-label="Legal"><a href="/privacy/">Privacy Notice</a><a href="/terms/">Terms</a></nav><p>Managed by <strong>FMB&amp;CO.</strong></p></div>
</div></footer>
`;
}

// Applies the shared layout to one page. Returns the page unchanged if it does not use the markers.
export function applyLayout(route, html) {
  if (!html.includes('<!-- site:header -->')) return html;
  if (!html.includes('<!-- site:footer -->')) throw Error(route + ' has a site header marker but no footer marker');
  if (!html.includes('</head>')) throw Error(route + ' has no </head> for the motion layer');
  // The motion layer loads in <head> so the first paint already knows whether motion is on.
  return html
    .replace('</head>', '  <link rel="stylesheet" href="/motion.css">\n  <script src="/motion.js"></script>\n</head>')
    .replace('<!-- site:header -->', header(route)).replace('<!-- site:footer -->', footer(route));
}
