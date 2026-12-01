// Public read-only data: announcements, the official candidate gallery and published results.
// Everything is rendered with textContent. Nothing here can change a record.
window.QOQPublic = (() => {
  async function post(action, body = {}, {signal} = {}) {
    const response = await fetch('/api/competition/' + action, {
      method: 'POST', credentials: 'same-origin', cache: 'no-store', signal,
      headers: {'Content-Type':'application/json', Accept:'application/json'}, body: JSON.stringify(body)
    });
    let data;
    try { data = await response.json(); } catch { data = null; }
    if (!response.ok || !data || typeof data !== 'object') {
      const error = new Error(typeof data?.error === 'string' ? data.error : 'Please try again.');
      error.status = response.status;
      throw error;
    }
    return data;
  }
  const make = (tag, text, className) => { const node = document.createElement(tag); if (text !== undefined && text !== null) node.textContent = text; if (className) node.className = className; return node; };
  const number = value => new Intl.NumberFormat('en-PH').format(Number(value || 0));
  const peso = centavos => new Intl.NumberFormat('en-PH', {style:'currency', currency:'PHP', maximumFractionDigits: Number(centavos) % 100 ? 2 : 0}).format(Number(centavos || 0) / 100);
  const when = value => new Intl.DateTimeFormat('en-PH', {dateStyle:'long', timeStyle:'short', timeZone:'Asia/Manila'}).format(new Date(value));
  const valid = item => item && typeof item.id === 'string' && typeof item.name === 'string' && item.name.trim();

  // One candidate card: number, portrait (or a monogram when no cleared portrait exists) and official name.
  function candidateCard(item, pointsPublic) {
    const card = make('article', undefined, 'candidate-card');
    const frame = make('div', undefined, 'candidate-portrait');
    if (typeof item.photoKey === 'string' && item.photoKey) {
      const img = make('img'); img.src = '/api/competition/photo/' + encodeURIComponent(item.photoKey); img.alt = 'Official portrait of ' + item.name; img.loading = 'lazy'; img.decoding = 'async';
      img.addEventListener('error', () => { img.remove(); frame.classList.add('no-portrait'); }, {once:true});
      frame.append(img);
    } else frame.classList.add('no-portrait');
    if (item.number != null) frame.append(make('span', String(item.number).padStart(2, '0'), 'candidate-number'));
    const body = make('div', undefined, 'candidate-body');
    if (item.number != null) body.append(make('p', 'CANDIDATE NO. ' + item.number, 'eyebrow'));
    body.append(make('h3', item.name));
    if (typeof item.bio === 'string' && item.bio) body.append(make('p', item.bio, 'candidate-bio'));
    if (pointsPublic && item.points != null) body.append(make('p', number(item.points) + ' points', 'candidate-points'));
    card.append(frame, body);
    return card;
  }

  const notices = document.getElementById('announcements');
  if (notices) {
    post('public.announcements').then(data => {
      const entries = (Array.isArray(data.announcements) ? data.announcements : []).filter(entry => typeof entry?.title === 'string' && typeof entry?.body === 'string');
      if (!entries.length) return;
      const fragment = document.createDocumentFragment();
      fragment.append(make('h2', 'Announcements'));
      for (const entry of entries) { const article = make('article'); article.append(make('h3', entry.title), make('p', entry.body)); fragment.append(article); }
      notices.replaceChildren(fragment);
      notices.hidden = false;
    }).catch(() => { notices.hidden = true; });
  }

  const gallery = document.getElementById('candidate-gallery');
  if (gallery) {
    const galleryStatus = document.getElementById('gallery-status');
    post('public.catalog').then(data => {
      const entries = (Array.isArray(data.candidates) ? data.candidates : []).filter(valid);
      const ended = ['closed', 'finalized'].includes(data.voting);
      const live = data.voting === 'open' && data.paymentsEnabled === true && Array.isArray(data.packages) && data.packages.length > 0;
      galleryStatus.hidden = live || ended || !entries.length;
      if (!galleryStatus.hidden) galleryStatus.textContent = 'Voting is not open. Select Vote to preview vote amounts for that candidate.';
      if (!entries.length) {
        document.getElementById('gallery-empty').hidden = false;
        return;
      }
      gallery.replaceChildren(...entries.map(item => {
        const card = candidateCard(item, data.pointsPublic === true);
        if (ended) return card;
        const link = make('a', 'Vote', 'vote-card-action' + (live ? '' : ' preview'));
        link.href = '/vote/?candidate=' + encodeURIComponent(item.id);
        link.setAttribute('aria-label', 'Vote for ' + item.name);
        card.append(link);
        return card;
      }));
    }).catch(() => { galleryStatus.textContent = 'The official roster could not be loaded. Please try again shortly.'; });
  }

  const placements = document.getElementById('placements');
  if (placements) {
    post('public.results').then(data => {
      if (data.published !== true || !Array.isArray(data.placements) || !data.placements.length) return;
      for (const entry of data.placements) {
        const item = make('li', undefined, entry.rank === 1 ? 'winner' : '');
        item.append(make('p', (entry.tied ? 'TIED · ' : '') + 'PLACE ' + entry.rank, 'eyebrow'), make('h2', entry.name));
        item.append(make('p', (entry.number != null ? 'Candidate No. ' + entry.number : '') + (entry.score != null ? ' · ' + Number(entry.score).toFixed(2) : ''), 'placement-detail'));
        placements.append(item);
      }
      placements.hidden = false;
      document.getElementById('results-empty').hidden = true;
      document.getElementById('results-status').textContent = 'Official results of ' + (data.edition || 'Queen of Quiapo 2027') + ', certified by the organizers.';
      const meta = document.getElementById('results-meta');
      meta.textContent = 'Certified ' + when(data.certifiedAt) + ' · published ' + when(data.publishedAt) + ' (Philippine time). Placements are by the judges’ scores.';
      meta.hidden = false;
    }).catch(() => {});
  }
  const venues = document.querySelectorAll('[data-screening-venue]');
  const applyLinks = document.querySelectorAll('[data-apply-open]');
  if (venues.length || applyLinks.length) post('public.applications').then(info => {
    if (typeof info?.screeningVenue === 'string' && info.screeningVenue.trim()) venues.forEach(node => { node.textContent = info.screeningVenue.trim(); });
    if (info?.open === true) applyLinks.forEach(node => { node.textContent = node.dataset.applyOpen; });
  }).catch(() => {});
  const award = document.getElementById('peoples-choice');
  if (award) {
    post('public.peoplesChoice').then(data => {
      if (data.published !== true || !Array.isArray(data.winners) || !data.winners.length) return;
      const host = document.getElementById('pc-winners');
      for (const w of data.winners) {
        const block = make('div', undefined, 'pc-winner');
        block.append(make('p', (w.number != null ? 'CANDIDATE NO. ' + w.number : 'CANDIDATE') + (data.tied ? ' · SHARED AWARD' : ''), 'eyebrow'), make('h3', w.name));
        if (w.points != null) block.append(make('p', number(w.points) + ' voting points', 'placement-detail'));
        host.append(block);
      }
      document.getElementById('pc-meta').textContent = 'Final points recorded ' + when(data.finalizedAt) + '. Announced ' + when(data.publishedAt) + ' (Philippine time). Separate from the judges’ placements.';
      award.hidden = false;
      document.getElementById('results-empty').hidden = true;
    }).catch(() => {});
  }
  return {post, make, number, peso, when, valid, candidateCard};
})();
