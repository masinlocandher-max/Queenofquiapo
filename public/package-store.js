// Package displays share authoritative catalog prices. Previewing never creates an order.
(() => {
  const {make, number, peso, post} = window.QOQPublic;
  const stones = new Map([
    ['quartz', 'quartz'], ['amethyst', 'amethyst'], ['sapphire', 'sapphire'],
    ['emerald', 'emerald'], ['ruby', 'ruby'], ['diamond', 'diamond']
  ]);
  window.QOQPackageCard = (item, action) => {
    const card = make('div', undefined, 'package-card editorial-ticket');
    const stone = stones.get(String(item.name).trim().toLowerCase());
    if (stone) {
      const art = make('div', undefined, 'ticket-art ticket-art--' + stone);
      const gem = make('span', undefined, 'ticket-gem');
      art.setAttribute('aria-hidden', 'true');
      art.append(gem);
      card.append(art);
    }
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
    if (!stone) header.append(ticket);
    header.append(make('p', 'VOTING PACKAGE', 'ticket-kicker'));
    const name = make('h3', item.name, 'ticket-name');
    const terms = make('div', undefined, 'ticket-terms');
    const points = make('p', undefined, 'ticket-points');
    points.append(make('strong', number(item.points)), document.createTextNode(' voting points'));
    terms.append(points, make('p', peso(item.priceCentavos), 'package-price'));
    card.append(header, name, terms);
    if (action) card.append(make('span', action, 'ticket-action'));
    return card;
  };
  const status = document.getElementById('store-status');
  if (!status) return;
  const link = document.querySelector('.store-link');
  post('public.catalog').then(catalog => {
    const live = catalog.paymentsEnabled === true && catalog.voting === 'open';
    const ended = ['closed','finalized'].includes(catalog.voting);
    status.textContent = ended ? 'Voting has closed' : live ? 'Voting is open' : 'Payments are not open';
    if (ended) {
      link.href = '/results/';
      link.textContent = 'View official results';
    }
  }).catch(() => {
    status.textContent = 'Voting status is temporarily unavailable';
  });
})();
