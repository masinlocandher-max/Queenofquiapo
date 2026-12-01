// Voting page: official candidates, voting packages and, only when the server says payments are live, checkout.
// Prices and points always come from the server. The browser never decides that a payment succeeded.
(() => {
  const {post, make, number, peso, valid, candidateCard} = window.QOQPublic;
  const byId = id => document.getElementById(id);
  const status = byId('vote-status'), candidateGrid = byId('queen-grid'), packageGrid = byId('package-grid');
  const checkout = byId('checkout'), soon = byId('payment-soon'), receipt = byId('order-receipt'), feedback = byId('checkout-feedback');
  if (!candidateGrid) return;
  let catalog = null, candidate = null, pack = null, pending = false, order = null, canPurchase = false, currentOrderRef = null, checkingOrder = false;
  const content = byId('vote-content'), unavailable = byId('vote-unavailable'), retry = byId('vote-retry'), orderStep = byId('order-step');
  // Store only the selected public IDs and a request key, never the buyer name or email.
  const newRequestId = () => self.crypto.randomUUID ? self.crypto.randomUUID() : ([1e7]+-1e3+-4e3+-8e3+-1e11).replace(/[018]/g, c => (c ^ self.crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
  const intentKey = 'qoq-order-intent';
  let intent = null;
  try { intent = JSON.parse(sessionStorage.getItem(intentKey)); } catch {}
  const clearIntent = () => { intent = null; try { sessionStorage.removeItem(intentKey); } catch {} };
  const displayName = item => (item.number != null ? 'No. ' + item.number + ' · ' : '') + item.name;

  function candidateLocation(id) {
    const url = new URL(location.href);
    if (id) url.searchParams.set('candidate', id);
    else url.searchParams.delete('candidate');
    // A package is a choice for a candidate, not a public entry point.
    url.searchParams.delete('package');
    if (url.hash === '#step-package') url.hash = '';
    history.replaceState(null, '', url);
  }
  function focusStep(node, target = node) {
    node.scrollIntoView({block:'start'});
    target.focus({preventScroll:true});
  }

  function choice(group, value, content, onPick) {
    const label = make('label', undefined, 'choice'), radio = make('input');
    radio.type = 'radio'; radio.name = group; radio.value = value;
    radio.addEventListener('change', onPick);
    label.append(radio, content);
    return label;
  }
  function summary() {
    byId('sum-candidate').textContent = candidate ? displayName(candidate) : 'Not selected';
    byId('sum-package').textContent = pack ? pack.name : 'Not selected';
    byId('sum-points').textContent = pack ? number(pack.points) + ' points' : '—';
    byId('sum-price').textContent = pack ? peso(pack.priceCentavos) : '—';
    byId('pay').disabled = !canPurchase || pending || checkingOrder || !candidate || !pack || !!order;
    for (const field of [...candidateGrid.querySelectorAll('button'), ...packageGrid.querySelectorAll('input'), ...checkout.querySelectorAll('input'), byId('change-candidate')]) field.disabled = pending;
  }
  function updatePackageStep() {
    const available = canPurchase && !!candidate && !!pack && !order;
    byId('review-step').hidden = !available;
    checkout.hidden = !available;
    summary();
  }
  function chooseCandidate(item) {
    if (pending || order) return;
    candidate = item;
    pack = null;
    checkout.elements.namedItem('agree').checked = false;
    feedback.textContent = '';
    candidateLocation(item.id);
    render();
    focusStep(byId('package-step'), byId('step-package'));
  }
  function returnToRoster() {
    if (pending) return;
    const from = candidate?.id;
    candidate = null;
    pack = null;
    checkout.elements.namedItem('agree').checked = false;
    feedback.textContent = '';
    candidateLocation(null);
    if (catalog) render();
    const previous = Array.from(candidateGrid.querySelectorAll('button')).find(button => button.dataset.candidate === from);
    focusStep(byId('candidate-step'), previous || byId('step-candidate'));
  }
  byId('change-candidate').addEventListener('click', returnToRoster);

  function render() {
    const candidates = (Array.isArray(catalog.candidates) ? catalog.candidates : []).filter(valid);
    const packages = (Array.isArray(catalog.packages) ? catalog.packages : []).filter(p => typeof p?.id === 'string' && typeof p.name === 'string' && Number.isSafeInteger(p.points) && Number.isSafeInteger(p.priceCentavos) && p.points >= 1000 && p.priceCentavos === p.points * 10);
    const ended = ['closed', 'finalized'].includes(catalog.voting);
    canPurchase = catalog.paymentsEnabled === true && catalog.voting === 'open' && candidates.length > 0 && packages.length > 0;
    const requested = new URLSearchParams(location.search).get('candidate');
    candidate = ended ? null : candidates.find(item => item.id === (candidate?.id || requested)) || null;
    const restoring = canPurchase && candidate && intent?.candidateId === candidate.id;
    pack = canPurchase && candidate ? packages.find(item => item.id === (pack?.id || (restoring ? intent.packageId : null))) || null : null;

    byId('roster-step-label').hidden = ended || !candidates.length;
    byId('packages-step-label').hidden = !candidate;
    candidateGrid.hidden = !candidates.length;
    byId('candidate-step').hidden = !!candidate || (ended && !candidates.length);
    byId('roster-empty').hidden = candidates.length > 0;
    const candidateHelp = byId('candidate-help');
    candidateHelp.hidden = ended || !candidates.length;
    candidateHelp.textContent = canPurchase ? 'Choose the candidate you want to support.' : 'Voting is not open. Select Vote to preview packages for that candidate.';
    candidateGrid.replaceChildren(...candidates.map(item => {
      const card = candidateCard(item, catalog.pointsPublic === true);
      if (ended) return card;
      const button = make('button', 'Vote', 'vote-card-action' + (canPurchase ? '' : ' preview'));
      button.type = 'button';
      button.dataset.candidate = item.id;
      button.setAttribute('aria-label', 'Vote for ' + item.name);
      button.addEventListener('click', () => chooseCandidate(item));
      card.append(button);
      return card;
    }));

    byId('package-step').hidden = !candidate || !!order;
    byId('step-package').textContent = canPurchase ? 'Choose a voting package' : 'Preview voting packages';
    byId('package-candidate').textContent = candidate ? 'For ' + displayName(candidate) : '';
    byId('packages-preview').hidden = canPurchase;
    byId('package-empty').hidden = packages.length > 0;
    packageGrid.hidden = !packages.length;
    if (canPurchase) packageGrid.setAttribute('role', 'radiogroup');
    else packageGrid.removeAttribute('role');
    packageGrid.replaceChildren(...(candidate ? packages.map(item => {
      const card = window.QOQPackageCard(item, canPurchase ? 'Select package' : null);
      if (!canPurchase) return card;
      return choice('package', item.id, card, () => {
        pack = item;
        checkout.elements.namedItem('agree').checked = false;
        feedback.textContent = '';
        updatePackageStep();
      });
    }) : []));
    for (const input of packageGrid.querySelectorAll('input')) input.checked = input.value === pack?.id;

    soon.hidden = canPurchase;
    byId('order-again').hidden = !canPurchase;
    status.textContent = ended ? 'Voting has closed' : canPurchase ? 'Voting is open' : 'Payment coming soon';
    status.dataset.state = ended ? 'closed' : canPurchase ? 'open' : 'preview';
    byId('payment-status-title').textContent = ended ? 'Voting has closed' : 'Payment coming soon';
    byId('payment-status-detail').textContent = ended ? 'No further purchases are accepted for this edition.'
      : 'No payment can be made yet. The organizers will announce the voting period and accepted payment methods here.';
    updatePackageStep();
  }
  const stateText = {created:'Order created. Payment has not been received.', awaiting_payment:'Waiting for your payment.', processing:'The payment provider is processing your payment.',
    paid:'Payment confirmed.', failed:'The payment did not go through. No points were added.', expired:'This order expired before payment. No points were added.', cancelled:'Payment was cancelled. No points were added.',
    refunded:'This payment was refunded and its points removed.', partially_refunded:'This payment was partly refunded.', reversed:'This payment was reversed and its points removed.'};
  function showOrder(next, checkoutUrl) {
    order = next; currentOrderRef = next.orderRef; clearIntent();
    try { sessionStorage.setItem('qoq-order', order.orderRef); } catch {}
    byId('order-ref').textContent = order.orderRef;
    byId('order-candidate').textContent = (order.candidate?.number != null ? 'No. ' + order.candidate.number + ' · ' : '') + (order.candidate?.name || '');
    byId('order-package').textContent = order.package + ' · ' + number(order.points) + ' points · ' + peso(order.amountCentavos);
    byId('order-state').textContent = stateText[order.status] || 'Status unavailable.';
    byId('order-note').textContent = order.creditStatus === 'credited' ? number(order.points) + ' points have been added to your candidate. Keep your order reference as your receipt.'
      : order.status === 'paid' ? 'Your payment is confirmed. The organizers will review when these points are counted, because it was confirmed outside the voting period.'
      : ['created','awaiting_payment','processing'].includes(order.status) ? 'Points are added only after the payment provider confirms your payment to us. If you have already paid, this can take a few minutes: check the status again.' : '';
    const pay = byId('order-pay'), link = checkoutUrl || order.checkoutUrl;
    pay.hidden = !(typeof link === 'string' && link.startsWith('https://') && ['created','awaiting_payment'].includes(order.status)); if (!pay.hidden) pay.href = link;
    checkout.hidden = true; byId('review-step').hidden = true; byId('package-step').hidden = true; orderStep.hidden = false; receipt.hidden = false; byId('order-title').focus();
    byId('order-again').hidden = !canPurchase;
  }
  async function refreshOrder(ref) {
    if (checkingOrder) return;
    currentOrderRef = ref; checkingOrder = true;
    byId('order-refresh').disabled = true; summary();
    try { showOrder(await post('order.status', {orderRef: ref})); }
    catch (error) {
      orderStep.hidden = false; receipt.hidden = false; byId('order-ref').textContent = ref;
      byId('order-state').textContent = typeof error.status === 'number' ? error.message : 'We could not reach the server. Check again shortly.';
      byId('order-again').hidden = !canPurchase;
    } finally {
      checkingOrder = false; byId('order-refresh').disabled = false; summary();
    }
  }

  checkout.addEventListener('submit', async event => {
    event.preventDefault();
    if (!canPurchase || pending || checkingOrder || order || !candidate || !pack) return;
    if (!checkout.reportValidity()) return;
    if (intent?.candidateId !== candidate.id || intent?.packageId !== pack.id || !/^[0-9a-f-]{36}$/i.test(intent?.requestId || '')) {
      intent = {candidateId: candidate.id, packageId: pack.id, requestId: newRequestId()};
      try { sessionStorage.setItem(intentKey, JSON.stringify(intent)); } catch {}
    }
    const purchase = {candidateId: candidate.id, packageId: pack.id, requestId: intent.requestId, email: checkout.elements.namedItem('email').value.trim(), name: checkout.elements.namedItem('name').value.trim()};
    pending = true; summary(); feedback.textContent = 'Creating your order…';
    try {
      const result = await post('order.create', purchase);
      feedback.textContent = '';
      showOrder(result.order, result.checkoutUrl);
    } catch (error) {
      feedback.textContent = typeof error.status === 'number' ? error.message : 'Your connection was interrupted. Try again with the same candidate, package and email to resume this order.';
    } finally { pending = false; summary(); }
  });
  byId('order-refresh').addEventListener('click', () => { if (currentOrderRef) refreshOrder(currentOrderRef); });
  byId('order-print').addEventListener('click', () => window.print());
  // Supporters may buy as often as they like. A finished order never blocks the next one.
  byId('order-again').addEventListener('click', () => {
    order = null; currentOrderRef = null; clearIntent();
    try { sessionStorage.removeItem('qoq-order'); } catch {}
    const url = new URL(location.href);
    if (url.searchParams.has('order')) {
      url.searchParams.delete('order');
      history.replaceState(null, '', url);
    }
    orderStep.hidden = true;
    receipt.hidden = true;
    checkout.reset();
    returnToRoster();
  });

  async function loadCatalog() {
    const fromRetry = document.activeElement === retry;
    retry.disabled = true;
    status.textContent = 'Checking voting availability…';
    status.dataset.state = 'loading';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      catalog = await post('public.catalog', {}, {signal: controller.signal});
      render();
      unavailable.hidden = true; content.hidden = false;
      if (canPurchase && !order && intent && candidate?.id === intent.candidateId && pack?.id === intent.packageId) {
        feedback.textContent = 'An order was started in this tab. Enter the same email to resume it.';
      }
      if (fromRetry) {
        status.setAttribute('tabindex', '-1');
        status.focus();
      }
    } catch {
      content.hidden = true; unavailable.hidden = false;
      status.textContent = 'Voting information unavailable';
      status.dataset.state = 'unavailable';
    } finally {
      clearTimeout(timer);
      retry.disabled = false;
      if (fromRetry && !unavailable.hidden) retry.focus();
    }
  }
  retry.addEventListener('click', loadCatalog);
  loadCatalog();
  let saved = new URLSearchParams(location.search).get('order');
  try { saved = saved || sessionStorage.getItem('qoq-order'); } catch {}
  if (/^QV-[A-F0-9]{32}$/.test(saved || '')) refreshOrder(saved);
})();
