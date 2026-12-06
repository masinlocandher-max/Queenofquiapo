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

// The managing agency's banner. Set AGENCY.url to its website (https://…) or a mailto: address to turn
// the offer into a link; while it is null the banner carries the message without inventing a contact.
export const AGENCY = {
  name: 'FMB&CO Senz Strategic Communication and Digital Solutions',
  url: null
};
const esc = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function agencyBanner() {
  const offer = AGENCY.url
    ? `<a class="agency-banner__cta" href="${esc(AGENCY.url)}"${/^https?:/.test(AGENCY.url) ? ' target="_blank" rel="noopener"' : ''}>Talk to FMB&amp;CO</a>`
    : '';
  const items = [
    `<span>This website is managed by <strong>${esc(AGENCY.name)}</strong></span>`,
    `<span>Need a website like this? <em>Websites, digital tools and strategic communication</em> for pageants, events and brands</span>`,
    `<span>Online applications · judging and tabulation · voting · official announcements, built in one platform</span>`
  ];
  const run = items.join('<i aria-hidden="true"></i>') + '<i aria-hidden="true"></i>';
  return `<aside class="agency-banner" aria-label="About this website" data-agency-banner>
  <div class="agency-banner__viewport"><div class="agency-banner__track"><div class="agency-banner__run">${run}</div><div class="agency-banner__run" aria-hidden="true">${run}</div></div></div>
  ${offer}<button class="agency-banner__pause" type="button" aria-pressed="false" data-agency-pause aria-label="Pause the moving banner"><svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true" focusable="false"><path d="M5 3.5v9M11 3.5v9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>
</aside>`;
}

export function header(route) {
  return `<a class="skip" href="#content">Skip to content</a>
${agencyBanner()}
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
    .replace('</head>', '  <link rel="stylesheet" href="/motion.css">\n  <link rel="stylesheet" href="/agency-banner.css">\n  <script src="/motion.js"></script>\n  <script defer src="/agency-banner.js"></script>\n</head>')
    .replace('<!-- site:header -->', header(route)).replace('<!-- site:footer -->', footer(route));
}
