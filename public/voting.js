// Voting page: official candidates, voting packages and, only when the server says payments are live, checkout.
// Prices and points always come from the server. The browser never decides that a payment succeeded.
(() => {
  const {post, make, number, peso, valid, candidateCard} = window.QOQPublic;
  const byId = id => document.getElementById(id);
  const status = byId('vote-status'), candidateGrid = byId('queen-grid');
  const checkout = byId('checkout'), soon = byId('payment-soon'), receipt = byId('order-receipt'), feedback = byId('checkout-feedback');
  const dialog = byId('vote-quantity-dialog'), quantityForm = byId('vote-quantity-form'), quantityChoices = byId('vote-amount-choices');
  const dialogSubmit = byId('vote-quantity-submit'), changeAmount = byId('change-amount'), changeCandidate = byId('change-candidate');
  if (!candidateGrid) return;
  let catalog = null, candidates = [], amounts = [], ended = false;
  let candidate = null, pack = null, pending = false, order = null, canPurchase = false, currentOrderRef = null, checkingOrder = false;
  let dialogCandidate = null, dialogAmount = null, dialogTrigger = null, proceeding = false;
  const content = byId('vote-content'), unavailable = byId('vote-unavailable'), retry = byId('vote-retry'), orderStep = byId('order-step');
  // Store only the selected public IDs and a request key, never the buyer name or email.
  const newRequestId = () => self.crypto.randomUUID ? self.crypto.randomUUID() : ([1e7]+-1e3+-4e3+-8e3+-1e11).replace(/[018]/g, c => (c ^ self.crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
  const intentKey = 'qoq-order-intent';
  let intent = null;
  try { intent = JSON.parse(sessionStorage.getItem(intentKey)); } catch {}
  const clearIntent = () => { intent = null; try { sessionStorage.removeItem(intentKey); } catch {} };
  const displayName = item => (item.number != null ? 'No. ' + item.number + ' · ' : '') + item.name;
  const voteCount = value => number(value) + ' votes';
  const buttonFor = id => Array.from(candidateGrid.querySelectorAll('button')).find(button => button.dataset.candidate === id);

  function candidateLocation(id) {
    const url = new URL(location.href);
    if (id) url.searchParams.set('candidate', id);
    else url.searchParams.delete('candidate');
    url.searchParams.delete('package');
    if (url.hash === '#step-package') url.hash = '';
    history.replaceState(null, '', url);
  }
  function focusStep(node, target = node) {
    node.scrollIntoView({block:'start'});
    target.focus({preventScroll:true});
  }
  function summary() {
    byId('sum-candidate').textContent = candidate ? displayName(candidate) : 'Not selected';
    byId('sum-votes').textContent = pack ? voteCount(pack.points) : '—';
    byId('sum-price').textContent = pack ? peso(pack.priceCentavos) : '—';
    byId('pay').disabled = !canPurchase || pending || checkingOrder || !candidate || !pack || !!order;
    for (const field of [...candidateGrid.querySelectorAll('button'), changeCandidate, changeAmount]) field.disabled = pending || checkingOrder;
    for (const field of checkout.querySelectorAll('input')) field.disabled = pending;
    updateDialog();
  }
  function updateCheckout() {
    const reviewing = canPurchase && !!candidate && !!pack && !order;
    byId('candidate-step').hidden = reviewing || !!order || (ended && !candidates.length);
    byId('review-step').hidden = !reviewing;
    checkout.hidden = !reviewing;
    summary();
  }

  function updateDialog() {
    dialogSubmit.disabled = !canPurchase || pending || checkingOrder || !!order || !dialogCandidate || !dialogAmount;
    byId('vote-quantity-total').textContent = dialogAmount
      ? voteCount(dialogAmount.points) + ' · ' + peso(dialogAmount.priceCentavos) : 'Select an amount';
  }
  function openVoteDialog(item, trigger) {
    if (ended || pending || checkingOrder || order || dialog.open) return;
    dialogCandidate = item;
    dialogAmount = candidate?.id === item.id ? pack : null;
    dialogTrigger = trigger;
    proceeding = false;
    byId('vote-quantity-candidate').textContent = 'For ' + displayName(item);
    byId('vote-quantity-status').hidden = canPurchase;
    byId('vote-amount-group').hidden = !amounts.length;
    byId('vote-quantity-empty').hidden = amounts.length > 0;
    quantityChoices.replaceChildren(...amounts.map(amount => {
      const label = make('label', undefined, 'vote-amount-option');
      const radio = make('input');
      radio.type = 'radio'; radio.name = 'quantity'; radio.value = amount.id; radio.checked = amount.id === dialogAmount?.id;
      radio.addEventListener('change', () => { dialogAmount = amount; updateDialog(); });
      label.append(radio, window.QOQPackageCard(amount));
      return label;
    }));
    updateDialog();
    dialog.showModal();
    dialog.scrollTop = 0;
    byId('vote-quantity-title').focus({preventScroll:true});
  }
  byId('vote-quantity-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    const restore = dialogTrigger;
    const continueToCheckout = proceeding;
    dialogCandidate = null; dialogAmount = null; dialogTrigger = null; proceeding = false;
    if (continueToCheckout) focusStep(byId('review-step'), byId('step-review'));
    else {
      if (!candidate && new URLSearchParams(location.search).has('candidate')) candidateLocation(null);
      (restore?.isConnected ? restore : byId('step-candidate')).focus({preventScroll:true});
    }
  });
  quantityForm.addEventListener('submit', event => {
    event.preventDefault();
    if (dialogSubmit.disabled || !dialogCandidate || !dialogAmount) return;
    candidate = dialogCandidate;
    pack = dialogAmount;
    checkout.elements.namedItem('agree').checked = false;
    feedback.textContent = '';
    candidateLocation(candidate.id);
    proceeding = true;
    updateCheckout();
    dialog.close();
  });
  changeAmount.addEventListener('click', () => { if (candidate) openVoteDialog(candidate, changeAmount); });

  function returnToRoster() {
    if (pending || checkingOrder) return;
    const from = candidate?.id;
    candidate = null; pack = null;
    checkout.elements.namedItem('agree').checked = false;
    feedback.textContent = '';
    candidateLocation(null);
    updateCheckout();
    focusStep(byId('candidate-step'), buttonFor(from) || byId('step-candidate'));
  }
  changeCandidate.addEventListener('click', returnToRoster);

  function render() {
    candidates = (Array.isArray(catalog.candidates) ? catalog.candidates : []).filter(valid);
    amounts = (Array.isArray(catalog.packages) ? catalog.packages : []).filter(p => typeof p?.id === 'string' && Number.isSafeInteger(p.points) && Number.isSafeInteger(p.priceCentavos) && p.points >= 1000 && p.priceCentavos === p.points * 10).sort((a, b) => a.points - b.points);
    ended = ['closed', 'finalized'].includes(catalog.voting);
    canPurchase = catalog.paymentsEnabled === true && catalog.voting === 'open' && candidates.length > 0 && amounts.length > 0;
    const candidateHelp = byId('candidate-help');
    byId('roster-step-label').hidden = ended || !candidates.length;
    candidateGrid.hidden = !candidates.length;
    byId('roster-empty').hidden = candidates.length > 0;
    candidateHelp.hidden = ended || !candidates.length;
    candidateHelp.textContent = canPurchase ? 'Choose the candidate you want to support.' : 'Voting is not open. Select Vote to preview vote amounts for that candidate.';
    candidateGrid.replaceChildren(...candidates.map(item => {
      const card = candidateCard(item, catalog.pointsPublic === true);
      if (ended) return card;
      const button = make('button', 'Vote', 'vote-card-action' + (canPurchase ? '' : ' preview'));
      button.type = 'button';
      button.dataset.candidate = item.id;
      button.setAttribute('aria-label', 'Vote for ' + item.name);
      button.setAttribute('aria-haspopup', 'dialog');
      button.setAttribute('aria-controls', dialog.id);
      button.addEventListener('click', () => openVoteDialog(item, button));
      card.append(button);
      return card;
    }));
    soon.hidden = canPurchase;
    byId('order-again').hidden = !canPurchase;
    status.textContent = ended ? 'Voting has closed' : canPurchase ? 'Voting is open' : 'Payment coming soon';
    status.dataset.state = ended ? 'closed' : canPurchase ? 'open' : 'preview';
    byId('payment-status-title').textContent = ended ? 'Voting has closed' : 'Payment coming soon';
    byId('payment-status-detail').textContent = ended ? 'No further purchases are accepted for this edition.'
      : 'No payment can be made yet. The organizers will announce the voting period and accepted payment methods here.';
    updateCheckout();
  }

  function restoreSelection() {
    if (ended || currentOrderRef || checkingOrder || order) return;
    const requested = new URLSearchParams(location.search).get('candidate');
    const item = candidates.find(item => item.id === requested);
    if (!item) return;
    const chosen = canPurchase && intent?.candidateId === item.id && amounts.find(amount => amount.id === intent.packageId);
    if (chosen) {
      candidate = item; pack = chosen;
      feedback.textContent = 'An order was started in this tab. Enter the same email to resume it.';
      updateCheckout();
    } else openVoteDialog(item, buttonFor(item.id));
  }
  const stateText = {created:'Order created. Payment has not been received.', awaiting_payment:'Waiting for your payment.', processing:'The payment provider is processing your payment.',
    paid:'Payment confirmed.', failed:'The payment did not go through. No points were added.', expired:'This order expired before payment. No points were added.', cancelled:'Payment was cancelled. No points were added.',
    refunded:'This payment was refunded and its points removed.', partially_refunded:'This payment was partly refunded.', reversed:'This payment was reversed and its points removed.'};
  function showOrder(next, checkoutUrl) {
    order = next; currentOrderRef = next.orderRef; clearIntent();
    try { sessionStorage.setItem('qoq-order', order.orderRef); } catch {}
    byId('order-ref').textContent = order.orderRef;
    byId('order-candidate').textContent = (order.candidate?.number != null ? 'No. ' + order.candidate.number + ' · ' : '') + (order.candidate?.name || '');
    byId('order-votes').textContent = voteCount(order.points);
    byId('order-amount').textContent = peso(order.amountCentavos);
    byId('order-state').textContent = stateText[order.status] || 'Status unavailable.';
    byId('order-note').textContent = order.creditStatus === 'credited' ? voteCount(order.points) + ' have been added to your candidate. Keep your order reference as your receipt.'
      : order.status === 'paid' ? 'Your payment is confirmed. The organizers will review when these points are counted, because it was confirmed outside the voting period.'
      : ['created','awaiting_payment','processing'].includes(order.status) ? 'Votes are added only after the payment provider confirms your payment to us. If you have already paid, this can take a few minutes: check the status again.' : '';
    const pay = byId('order-pay'), link = checkoutUrl || order.checkoutUrl;
    pay.hidden = !(typeof link === 'string' && link.startsWith('https://') && ['created','awaiting_payment'].includes(order.status)); if (!pay.hidden) pay.href = link;
    updateCheckout();
    orderStep.hidden = false; receipt.hidden = false; byId('order-title').focus();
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
      feedback.textContent = typeof error.status === 'number' ? error.message : 'Your connection was interrupted. Try again with the same candidate, vote amount and email to resume this order.';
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
      restoreSelection();
      if (fromRetry && !dialog.open) {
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
