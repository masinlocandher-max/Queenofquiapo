// Applicant self-service: confirm an application arrived. Withdrawals go to the organizers by email.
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
  // Prefill from a receipt in this tab, if there is one.
  try { const saved = JSON.parse(sessionStorage.getItem('qoq-apply-receipt')); if (saved?.reference) { $('status-form').reference.value = saved.reference;  } } catch {}
  const tidyReference = text => text.trim().toUpperCase().replace(/\s+/g, '');
  const show = (node, message) => { node.textContent = message; node.hidden = !message; if (message) node.focus(); };

  const statusForm = $('status-form');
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

})();
