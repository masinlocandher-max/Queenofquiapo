// Past winners gallery for the About page, built from config/past-winners.json at build time.
//
// Each entry is published only with a real photo in public/assets/winners/, a photo credit, and a record of who gave
// permission and when. With no entries, the About page shows no gallery at all: nothing is invented or left as a placeholder.
import {readFile, stat} from 'node:fs/promises';
import {join} from 'node:path';

const MAX_PHOTO_BYTES = 600 * 1024;   // keeps the About page quick on mobile data
const PHOTO = /^[a-z0-9][a-z0-9-]{0,80}\.(webp|jpe?g|png)$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const escapeHtml = text => String(text).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
const text = (value, max) => typeof value === 'string' && value.trim() && value.trim().length <= max;

// Returns the entries sorted newest first, or throws an Error listing every problem found.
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
    const key = entry.year + '|' + String(entry.title).toLowerCase();
    if (seen.has(key)) problems.push(where + ': another entry already has this year and title'); seen.add(key);
    if (!PHOTO.test(entry.photo || '')) { problems.push(where + ': photo must be a file name like 2016-alexis.webp in public/assets/winners/'); continue; }
    try {
      const info = await stat(join(publicDir, 'assets', 'winners', entry.photo));
      if (info.size > MAX_PHOTO_BYTES) problems.push(where + ': photo is ' + Math.round(info.size / 1024) + ' KB; resize it to 600 KB or less (about 1200 px tall is plenty)');
    } catch { problems.push(where + ': photo public/assets/winners/' + entry.photo + ' was not found'); }
  }
  if (problems.length) throw Error('Past winners cannot be published:\n  - ' + problems.join('\n  - '));
  return [...entries].sort((a, b) => b.year - a.year || a.title.localeCompare(b.title));
}

export function renderWinners(entries) {
  if (!entries.length) return '';
  const cards = entries.map(entry => `
          <figure class="past-queen">
            <img src="/assets/winners/${escapeHtml(entry.photo)}" alt="${escapeHtml(entry.alt.trim())}" width="600" height="800" loading="lazy" decoding="async"${entry.focus && entry.focus !== 'center' ? ` style="object-position:center ${entry.focus}"` : ''}>
            <figcaption><span class="past-queen-year">${escapeHtml(entry.year)} · ${escapeHtml(entry.title.trim())}</span><strong>${escapeHtml(entry.name.trim())}</strong><small>Photo: ${escapeHtml(entry.credit.trim())}</small></figcaption>
          </figure>`).join('');
  return `
      <section class="story-part past-queens" aria-labelledby="past-queens-title">
        <h2 id="past-queens-title">Past queens</h2>
        <p>The queens who have carried the crown of Quiapo, shown with their permission.</p>
        <div class="past-queen-grid">${cards}
        </div>
      </section>`;
}

export async function pastWinnersSection(root, configPath = join(root, 'config/past-winners.json')) {
  let entries;
  try { entries = JSON.parse(await readFile(configPath, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return ''; throw Error('config/past-winners.json is not valid JSON: ' + error.message); }
  return renderWinners(await validateWinners(entries, join(root, 'public')));
}
