// The homepage and Apply use the same server check and never infer availability from dates.
const availabilityCopy = {
  checking: ['Checking application availability…', 'You can read the requirements or check a previous application while we check.'],
  closed: ['Applications are currently paused', 'New applications are not being accepted. Already applied? You can still check your status.'],
  open: ['Applications are open', 'Read and agree to the Application Terms before starting the form.'],
  unavailable: ['Application availability is temporarily unavailable', 'We could not confirm whether applications are open. Try checking again.']
};

export function setupApplicationAvailability(root, onState = () => {}, {
  scope = root, fetcher = globalThis.fetch, timeoutMs = 8000
} = {}) {
  const heading = root.querySelector('[data-intake-heading]');
  const info = root.querySelector('[data-intake-info]');
  const retry = root.querySelector('[data-intake-retry]');
  const pauseNote = root.querySelector('[data-intake-pause-note]');
  const actions = [...scope.querySelectorAll('[data-intake-label-open]')].map(node => ({
    node, label: node.textContent, href: node.getAttribute('href')
  }));
  let checking = false;
  function setState(state, data = null, message = '') {
    root.dataset.state = state;
    heading.textContent = availabilityCopy[state][0];
    info.textContent = message || availabilityCopy[state][1];
    if (pauseNote) pauseNote.hidden = state !== 'closed';
    const showRetry = state === 'unavailable' || (state === 'closed' && (message || Object.hasOwn(root.dataset,'intakeRetryClosed')))
      || (state === 'checking' && !retry.hidden);
    if (!showRetry && retry === retry.ownerDocument.activeElement) heading.focus({preventScroll:true});
    retry.hidden = !showRetry;
    if (state === 'checking') retry.setAttribute('aria-disabled','true');
    else retry.removeAttribute('aria-disabled');
    for (const {node, label, href} of actions) {
      node.textContent = state === 'open' ? node.dataset.intakeLabelOpen : label;
      node.setAttribute('href', state === 'open' && node.dataset.intakeHrefOpen ? node.dataset.intakeHrefOpen : href);
    }
    onState(state, data);
  }
  async function check() {
    if (checking) return;
    checking = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    setState('checking');
    try {
      const response = await fetcher('/api/applications/availability', {
        credentials:'same-origin', cache:'no-store', headers:{Accept:'application/json'}, signal:controller.signal
      });
      if (!response.ok) throw Error('Availability check failed');
      const data = await response.json();
      if (typeof data?.open !== 'boolean') throw Error('Invalid availability response');
      setState(data.open ? 'open' : 'closed', data);
    } catch {
      setState('unavailable');
    } finally {
      checking = false;
      clearTimeout(timer);
    }
  }
  retry.addEventListener('click', check);
  return {check, setState};
}

const home = typeof document !== 'undefined' && document.querySelector('[data-intake-home]');
if (home) setupApplicationAvailability(home, undefined, {scope: document}).check();
