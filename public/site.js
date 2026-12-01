// Shared public behaviour: application intake state. Elements carry data-intake-show="open" or "checking closed error";
// the matching ones are shown. Without JavaScript the "View application requirements" path stays visible.
(() => {
  const shown = document.querySelectorAll('[data-intake-show]'), notes = document.querySelectorAll('[data-intake-note]');
  if (!shown.length && !notes.length) return;
  const labels = {checking: 'Checking applications…', open: 'Applications are open', closed: 'Applications are not open right now', error: 'Application status is temporarily unavailable'};
  const set = state => {
    for (const node of shown) node.hidden = !node.dataset.intakeShow.split(' ').includes(state);
    for (const node of notes) { node.dataset.state = state; node.textContent = labels[state]; node.hidden = false; }
  };
  set('checking');
  fetch('/api/applications/availability', {credentials: 'same-origin', cache: 'no-store', headers: {Accept: 'application/json'}})
    .then(response => response.ok ? response.json() : Promise.reject(Error('unavailable')))
    .then(data => set(data.open === true ? 'open' : data.open === false ? 'closed' : 'error'))
    .catch(() => set('error'));
})();
