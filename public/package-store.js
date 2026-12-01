// Vote amounts display the catalog quantities and prices without internal package names.
(() => {
  const {make, number, peso, post} = window.QOQPublic;
  window.QOQPackageCard = item => {
    const amount = make('span', undefined, 'vote-amount');
    const count = make('span', number(item.points) + ' votes', 'vote-amount-count');
    const price = make('span', peso(item.priceCentavos), 'vote-amount-price');
    amount.append(count, price);
    return amount;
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
