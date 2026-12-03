// Historical winners gallery, built from config/past-winners.json at build time.
//
// Each entry is published only with a real photo in public/assets/winners/, a photo credit, and a record of who gave
// publication approval and when. With no entries, no gallery is rendered.
import {readFile, stat} from 'node:fs/promises';
import {join} from 'node:path';

const MAX_PHOTO_BYTES = 600 * 1024;   // keeps the homepage archive quick on mobile data
const PHOTO = /^[a-z0-9][a-z0-9-]{0,80}\.(webp|jpe?g|png)$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const escapeHtml = text => String(text).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
const text = (value, max) => typeof value === 'string' && value.trim() && value.trim().length <= max;

// Returns the entries in chronological order, or throws an Error listing every problem found.
export async function validateWinners(entries, publicDir) {
  if (!Array.isArray(entries)) throw Error('config/past-winners.json must be a list');
  const problems = [], seen = new Set();
  for (const [index, entry] of entries.entries()) {
    const where = `past winner #${index + 1}${entry?.name ? ' (' + entry.name + ')' : ''}`;
    if (!entry || typeof entry !== 'object') { problems.push(where + ': not an entry'); continue; }
    const thisYear = new Date().getFullYear();
    if (!Number.isInteger(entry.year) || entry.year < 1980 || entry.year >= thisYear + 1) problems.push(where + ': year must be a past year, written as a number');
    if (!text(entry.title, 80)) problems.push(where + ': title is required (for example "Miss Gay Quiapo")');
    if (!text(entry.name, 120)) problems.push(where + ': name is required');
    if (!text(entry.alt, 200)) problems.push(where + ': alt (a short description of the photo for screen readers) is required');
    if (!text(entry.credit, 120)) problems.push(where + ': credit (who took the photo) is required');
    if (!entry.permission || !text(entry.permission.by, 120) || !DATE.test(entry.permission.date || '')) {
      problems.push(where + ': permission must record who agreed to publication and the date, e.g. {"by": "The winner, in writing", "date": "2026-12-01"}');
    }
    if (entry.focus !== undefined && !/^(top|center|bottom)$/.test(entry.focus)) problems.push(where + ': focus must be top, center or bottom');
    if (entry.cutout !== undefined && entry.cutout !== 'full-length') problems.push(where + ': cutout must be full-length if supplied');
    if (entry.framing !== undefined && !/^(closer|wider)$/.test(entry.framing)) problems.push(where + ': framing must be closer or wider if supplied');
    const key = entry.year + '|' + String(entry.title).toLowerCase();
    if (seen.has(key)) problems.push(where + ': another entry already has this year and title'); seen.add(key);
    if (!PHOTO.test(entry.photo || '')) { problems.push(where + ': photo must be a file name like 2016-alexis.webp in public/assets/winners/'); continue; }
    try {
      const info = await stat(join(publicDir, 'assets', 'winners', entry.photo));
      if (info.size > MAX_PHOTO_BYTES) problems.push(where + ': photo is ' + Math.round(info.size / 1024) + ' KB; resize it to 600 KB or less (about 1200 px tall is plenty)');
    } catch { problems.push(where + ': photo public/assets/winners/' + entry.photo + ' was not found'); }
  }
  if (problems.length) throw Error('Past winners cannot be published:\n  - ' + problems.join('\n  - '));
  return [...entries].sort((a, b) => a.year - b.year || a.title.localeCompare(b.title));
}

export function renderWinners(entries) {
  if (!entries.length) return '';
  const cards = entries.map(entry => `
        <li data-winner-slide><figure class="past-queen">
            <div class="past-queen-media"${entry.cutout === 'full-length' ? ' data-winner-cutout="full-length"' : ''}${entry.framing ? ` data-winner-framing="${escapeHtml(entry.framing)}"` : ''}><img src="/assets/winners/${escapeHtml(entry.photo)}" alt="${escapeHtml(entry.alt.trim())}" width="600" height="800" loading="lazy" decoding="async"${entry.focus && entry.focus !== 'center' ? ` style="object-position:center ${entry.focus}"` : ''}></div>
            <figcaption><span class="past-queen-year"><time datetime="${escapeHtml(entry.year)}">${escapeHtml(entry.year)}</time> · ${escapeHtml(entry.title.trim())}</span><strong>${escapeHtml(entry.name.trim())}</strong><small>Portrait · ${escapeHtml(entry.credit.trim())}</small></figcaption>
        </figure></li>`).join('');
  const timeline = entries.map((entry, i) =>
    `<button type="button" class="winners-year-link" data-winners-year="${i + 1}" aria-controls="winners-track" aria-label="${escapeHtml(entry.year + ', ' + entry.name.trim())}">${escapeHtml(entry.year)}</button>`).join('');
  return `
    <section id="past-winners" class="winners-archive" aria-labelledby="winners-heading">
      <header class="winners-head wrap">
        <p class="winners-kicker">Past Winners</p>
        <h2 id="winners-heading">The crown, through time</h2>
        <p class="winners-intro">From Miss Gay Quiapo to Queen of Quiapo, meet some of the women who carried the crown.</p>
      </header>
      <div class="winners-gallery">
        <span class="winners-watermark" data-winners-watermark aria-hidden="true" hidden></span>
        <div class="winners-controls wrap" hidden>
          <button class="winners-step" type="button" data-winners-prev aria-controls="winners-track">Previous</button>
          <div class="winners-years" role="group" aria-label="Jump to a year">${timeline}</div>
          <button class="winners-step" type="button" data-winners-next aria-controls="winners-track">Next</button>
          <button class="winners-playback" type="button" data-winners-playback aria-controls="winners-track">Pause slideshow</button>
          <span class="winners-sr-only" role="status" data-winners-status></span>
        </div>
        <ol class="past-queen-grid wrap" id="winners-track" aria-label="Titleholders in chronological order">${cards}
        </ol>
      </div>
    </section>`;
}

export async function pastWinnersSection(root, configPath = join(root, 'config/past-winners.json')) {
  let entries;
  try { entries = JSON.parse(await readFile(configPath, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return ''; throw Error('config/past-winners.json is not valid JSON: ' + error.message); }
  return renderWinners(await validateWinners(entries, join(root, 'public')));
}
