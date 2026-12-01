// Applicant self-service: look up an application or withdraw it with the private key from the receipt.
(() => {
  const $ = id => document.getElementById(id);
  const when = value => new Intl.DateTimeFormat('en-PH', {dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Manila'}).format(new Date(value));
  const stages = {
    received: ['Received', 'Your application arrived and is waiting for review.'],
    review: ['In review', 'The organizers are reviewing your application.'],
    correction: ['Please expect a message', 'The organizers need you to correct or add something. They will contact you at the email or mobile number you gave.'],
    reviewed: ['Reviewed', 'Your application has been reviewed. The organizers will contact you directly about the result.'],
    withdrawn: ['Withdrawn', 'This application has been withdrawn.']
  };
  const statusForm = $('status-form'), withdrawForm = $('withdraw-form');
  const withdrawPanel = $('withdraw-panel'), withdrawSubmit = $('withdraw-submit');
  const receiptStorage = 'qoq-apply-receipt';
  // A new device can enter both values manually. Prefill only data already saved in this tab.
  try {
    const saved = JSON.parse(sessionStorage.getItem(receiptStorage));
    if (saved?.reference) {
      statusForm.elements.reference.value = withdrawForm.elements.reference.value = saved.reference;
      withdrawForm.elements.key.value = typeof saved.key === 'string' ? saved.key : '';
    }
  } catch {}
  // Native details do not open automatically on every browser when followed from a privacy link.
  if (window.location.hash === '#withdraw-panel') withdrawPanel.open = true;
  const tidyReference = text => text.trim().toUpperCase().replace(/\s+/g, '');
  const show = (node, message) => { node.textContent = message; node.hidden = !message; if (message) node.focus(); };

  statusForm.addEventListener('submit', async event => {
    event.preventDefault();
    show($('status-error'), ''); $('status-result').hidden = true;
    if (!statusForm.reportValidity()) return;
    $('status-submit').disabled = true;
    try {
      const response = await fetch('/api/applications/status', {method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: {'Content-Type': 'application/json', Accept: 'application/json'},
        body: JSON.stringify({reference: tidyReference(statusForm.reference.value), email: statusForm.email.value.trim()})});
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.stage) throw Error(typeof data?.error === 'string' ? data.error : 'Please try again in a moment.');
      const [title, body] = stages[data.stage] || stages.received;
      $('result-ref').textContent = 'REFERENCE ' + data.reference; $('result-title').textContent = title; $('result-body').textContent = body;
      $('result-time').textContent = data.submittedAt ? 'Received ' + when(data.submittedAt) + ' (Philippine time).' : '';
      $('status-result').hidden = false; $('result-title').focus();
    } catch (failure) {
      show($('status-error'), failure instanceof TypeError ? 'No connection. Check your internet and try again.' : failure.message);
    } finally { $('status-submit').disabled = false; }
  });

  withdrawForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (withdrawSubmit.disabled) return;
    show($('withdraw-error'), '');
    if (!withdrawForm.reportValidity()) return;
    const reference = tidyReference(withdrawForm.elements.reference.value);
    const key = withdrawForm.elements.key.value.trim().toLowerCase();
    if (!/^QOQ-[A-F0-9]{16}$/.test(reference) || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(key)) {
      show($('withdraw-error'), 'Check the reference number and the private key from your receipt.');
      return;
    }
    if (!window.confirm('Permanently withdraw this application and delete both photographs?')) return;
    const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 30000);
    withdrawSubmit.disabled = true;
    withdrawSubmit.textContent = 'Withdrawing…';
    try {
      const response = await fetch('/api/applications/' + encodeURIComponent(reference), {
        method:'DELETE', credentials:'same-origin', cache:'no-store', signal:controller.signal,
        headers:{Accept:'application/json','X-Application-Token':key}
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || data?.ok !== true) {
        throw Error(response.status === 404 ? 'That reference number and withdrawal key do not match an application. Check both, or ask the organizers for help.'
          : typeof data?.error === 'string' ? data.error : 'We could not confirm withdrawal. Please try again.');
      }
      try {
        const saved = JSON.parse(sessionStorage.getItem(receiptStorage));
        if (saved?.reference === reference) sessionStorage.removeItem(receiptStorage);
      } catch {}
      withdrawForm.reset();
      if ($('result-ref').textContent === 'REFERENCE ' + reference) $('status-result').hidden = true;
      withdrawPanel.hidden = true; $('withdraw-done').hidden = false; $('withdraw-done-title').focus();
    } catch (failure) {
      show($('withdraw-error'), failure.name === 'AbortError' || failure instanceof TypeError
        ? 'Your connection was interrupted. Try again to confirm withdrawal.' : failure.message);
    } finally {
      clearTimeout(timeout);
      withdrawSubmit.disabled = false;
      withdrawSubmit.textContent = 'Withdraw permanently';
    }
  });
})();
