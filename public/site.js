// Application information always works. Only a confirmed open window changes the wording to Start.
(() => {
  const actions = [...document.querySelectorAll('[data-intake-label-open]')].map(node => ({node, fallback:node.textContent}));
  const notes = document.querySelectorAll('[data-intake-note]');
  if (!actions.length && !notes.length) return;
  const labels = {
    checking:'Checking application availability…',
    open:'Applications are open',
    closed:'Applications are not open right now',
    error:'Application availability is temporarily unavailable'
  };
  const set = state => {
    for (const {node,fallback} of actions) node.textContent = state === 'open' ? node.dataset.intakeLabelOpen : fallback;
    for (const node of notes) {
      node.dataset.state = state;
      node.textContent = labels[state];
    }
  };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  set('checking');
  fetch('/api/applications/availability', {
    credentials:'same-origin', cache:'no-store', headers:{Accept:'application/json'}, signal:controller.signal
  })
    .then(response => response.ok ? response.json() : Promise.reject(Error('unavailable')))
    .then(data => set(data?.open === true ? 'open' : data?.open === false ? 'closed' : 'error'))
    .catch(() => set('error'))
    .finally(() => clearTimeout(timer));
})();
