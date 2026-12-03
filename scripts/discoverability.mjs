// Keep the existing canonical host on already-published public information pages.
// Private, dormant and transactional pages are excluded.
const origin = 'https://queenofquiapo.com';
const discoverable = ['/', '/apply/', '/schedule/', '/privacy/', '/terms/'];

export function addCanonical(route, html) {
  if (!discoverable.includes(route)) return html;
  return html.replace('</head>', `  <link rel="canonical" href="${origin}${route}">\n</head>`);
}
