// Package displays share authoritative catalog prices. Previewing never creates an order.
(() => {
  const {make, number, peso, post} = window.QOQPublic;
  window.QOQPackageCard = (item, action) => {
    const card = make('div', undefined, 'package-card editorial-ticket');
    const header = make('div', undefined, 'ticket-heading');
    const svgNS = 'http://www.w3.org/2000/svg';
    const ticket = document.createElementNS(svgNS, 'svg');
    ticket.setAttribute('class', 'ticket-icon');
    ticket.setAttribute('viewBox', '0 0 24 24');
    ticket.setAttribute('aria-hidden', 'true');
    ticket.setAttribute('focusable', 'false');
    const outline = document.createElementNS(svgNS, 'path');
    outline.setAttribute('d', 'M3 6.5h18v3a2.5 2.5 0 0 0 0 5v3H3v-3a2.5 2.5 0 0 0 0-5v-3Zm12 0v2.5m0 2v2m0 2v2.5');
    ticket.append(outline);
    header.append(ticket, make('p', 'VOTING PACKAGE', 'ticket-kicker'));
    const name = make('h3', item.name, 'ticket-name');
    const terms = make('div', undefined, 'ticket-terms');
    const points = make('p', undefined, 'ticket-points');
    points.append(make('strong', number(item.points)), document.createTextNode(' voting points'));
    terms.append(points, make('p', peso(item.priceCentavos), 'package-price'));
    card.append(header, name, terms, make('span', action, 'ticket-action'));
    return card;
  };
  const grid = document.getElementById('store-packages'); if (!grid) return;
  post('public.catalog').then(catalog => {
    const packages = (catalog.packages || []).filter(p => typeof p.name === 'string' && Number.isSafeInteger(p.points) && p.points >= 1000 && Number.isSafeInteger(p.priceCentavos) && p.priceCentavos === p.points*10);
    const live = catalog.paymentsEnabled === true && catalog.voting === 'open';
    document.getElementById('store-status').textContent = live ? 'Voting is open' : ['closed','finalized'].includes(catalog.voting) ? 'Voting has closed' : 'Payment coming soon';
    grid.replaceChildren(...packages.map(item => {
      const link = make('a', undefined, 'stone-product'); link.href = '/vote/?package=' + encodeURIComponent(item.id) + '#step-package';
      link.setAttribute('aria-label',item.name + ': ' + peso(item.priceCentavos) + ' for ' + number(item.points) + ' voting points. View package.');
      link.append(window.QOQPackageCard(item,'View package')); return link;
    }));
    if (!packages.length) grid.append(make('p','The package collection is being prepared. Please check back soon.','store-loading'));
  }).catch(() => { grid.replaceChildren(make('p','The package collection is temporarily unavailable. Please try again shortly.','store-loading')); });
})();
