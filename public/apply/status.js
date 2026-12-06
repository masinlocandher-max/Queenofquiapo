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

  const statusSubmit = $('status-submit'), referenceField = statusForm.elements.reference;
  const emailField = statusForm.elements.email, statusProgress = $('status-progress');
  const statusError = $('status-error'), statusResult = $('status-result');
  let statusRequest = null;
  function clearStatus(request) {
    if (statusRequest !== request) return;
    statusRequest = null;
    statusSubmit.removeAttribute('aria-disabled');
    statusProgress.textContent = '';
  }
  statusForm.addEventListener('input', () => {
    referenceField.setCustomValidity('');
    show(statusError, '');
    statusResult.hidden = true;
    if (statusRequest) {
      statusRequest.abort();
      clearStatus(statusRequest);
    }
  });

  statusForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (statusRequest) return;
    show(statusError, '');
    statusResult.hidden = true;
    const reference = referenceField.value.trim();
    const email = emailField.value.trim();
    // Keep the hyphen and all 16 hex digits intact. Ignore outer whitespace and ASCII case only.
    referenceField.setCustomValidity(referenceField.value && !/^QOQ-[A-F0-9]{16}$/i.test(reference)
      ? 'Enter the full reference from your receipt, including QOQ-.' : '');
    if (!statusForm.reportValidity()) return;
    const canonicalReference = reference.toUpperCase();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    statusRequest = controller;
    statusSubmit.setAttribute('aria-disabled', 'true');
    statusProgress.textContent = 'Checking application status…';
    try {
      const response = await fetch('/api/applications/status', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
        headers: {'Content-Type': 'application/json', Accept: 'application/json'},
        body: JSON.stringify({reference: canonicalReference, email})
      });
      if (statusRequest !== controller) return;
      if (response.status === 404) throw Error('No application matches that reference number and email address. Check both and try again.');
      if (response.status === 429) throw Error('Too many status checks. Wait a few minutes and try again.');
      const data = await response.json().catch(() => null);
      if (statusRequest !== controller) return;
      if (!response.ok || data?.reference !== canonicalReference || !Object.hasOwn(stages, data.stage)) {
        throw Error('We can’t check your status right now. Please try again in a moment.');
      }
      const [title, body] = stages[data.stage];
      $('result-ref').textContent = 'REFERENCE ' + canonicalReference;
      $('result-title').textContent = title;
      $('result-body').textContent = body;
      $('result-time').textContent = Number.isFinite(Date.parse(data.submittedAt))
        ? 'Received ' + when(data.submittedAt) + ' (Philippine time).' : '';
      statusResult.hidden = false;
      $('result-title').focus();
    } catch (failure) {
      if (statusRequest === controller) show(statusError, failure.name === 'AbortError'
        ? 'This check took too long. Please try again.'
        : failure instanceof TypeError ? 'No connection. Check your internet and try again.' : failure.message);
    } finally {
      clearTimeout(timeout);
      clearStatus(controller);
    }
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
