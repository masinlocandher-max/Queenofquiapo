// The homepage is a showcase. It offers the application only after the server confirms that
// applications are open; paused, unavailable, slow or malformed answers leave the page unchanged.
export async function offerApplicationWhenOpen(doc, {fetcher = globalThis.fetch, timeoutMs = 6000} = {}) {
  const actions = doc.querySelector('.home-reign-actions');
  if (!actions || actions.querySelector('[data-home-apply]')) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let data;
  try {
    const response = await fetcher('/api/applications/availability', {
      credentials: 'same-origin', cache: 'no-store', headers: {Accept: 'application/json'}, signal: controller.signal
    });
    if (!response.ok) return false;
    data = await response.json();
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
  if (data?.open !== true) return false;
  const apply = doc.createElement('a');
  apply.className = 'btn btn--light home-apply';
  apply.href = '/apply/';
  apply.dataset.homeApply = '';
  apply.textContent = 'Start an application';
  // The archive link steps back to a secondary action once the application leads.
  for (const link of actions.querySelectorAll('.btn--light')) {
    link.classList.replace('btn--light', 'btn--outline-light');
  }
  actions.prepend(apply);
  return true;
}

if (typeof document !== 'undefined') offerApplicationWhenOpen(document);
