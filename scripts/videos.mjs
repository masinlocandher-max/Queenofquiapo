// Video features, rendered at build time from config/videos.json.
//
//   screening — the Official Screening announcement, on the Schedule page beside Screening Day.
//   anthem    — the "Queen of Quiapo" lyric video (Pageant OST), on the homepage after the pageant's story.
//
// Video files are never packed into the site: every public file ships inside the Worker bundle, and a 90-second
// vertical video would be many times the size of the whole site. Each video is linked from an HTTPS host instead.
// A video with no address shows nothing at all; there is no empty player and no placeholder.
import {readFile, stat} from 'node:fs/promises';
import {join} from 'node:path';

const esc = text => String(text).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
const LOCAL_FILE = /^[a-z0-9][a-z0-9-]{0,80}\.(webp|jpe?g|png|vtt)$/;
const LIMITS = {poster: 400 * 1024, captions: 200 * 1024};

function httpsUrl(value, allowLocal) {
  if (typeof value !== 'string' || value.length > 2000) return false;
  try {
    const url = new URL(value);
    if (url.username || url.password) return false;
    if (url.protocol === 'https:') return true;
    return allowLocal && url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);   // local rehearsals only
  } catch { return false; }
}

async function checkFile(problems, where, field, value, publicDir, allowLocal, extensions) {
  if (value === null || value === undefined) return;
  if (httpsUrl(value, allowLocal)) return;
  if (!LOCAL_FILE.test(value) || !extensions.test(value)) { problems.push(`${where}: ${field} must be a file name in public/assets/video/ or an https:// address`); return; }
  try {
    const info = await stat(join(publicDir, 'assets', 'video', value));
    if (info.size > LIMITS[field]) problems.push(`${where}: ${field} is ${Math.round(info.size / 1024)} KB; keep it under ${LIMITS[field] / 1024} KB`);
  } catch { problems.push(`${where}: ${field} public/assets/video/${value} was not found`); }
}

export async function validateVideos(config, publicDir, {allowLocal = false} = {}) {
  const problems = [];
  if (!config || typeof config !== 'object' || !config.videos || typeof config.videos !== 'object') throw Error('config/videos.json must contain a "videos" object');
  if (config.instagram != null && !/^https:\/\/(www\.)?instagram\.com\/[A-Za-z0-9._]{1,30}\/?$/.test(config.instagram)) problems.push('instagram must be null or an https://www.instagram.com/<account> address');
  const text = (where, field, value, max, required) => {
    if (value == null || value === '') { if (required) problems.push(`${where}: ${field} is required`); return; }
    if (typeof value !== 'string' || value.trim().length > max) problems.push(`${where}: ${field} must be text of at most ${max} characters`);
  };
  for (const [name, video] of Object.entries(config.videos)) {
    const where = 'video "' + name + '"';
    if (!['screening', 'anthem'].includes(name)) { problems.push(where + ': unknown video (expected screening or anthem)'); continue; }
    if (video.src == null) continue;   // not published yet
    if (!httpsUrl(video.src, allowLocal)) {
      problems.push(where + ': src must be an https:// address of the hosted video' + (/\.(mp4|mov|webm)$/i.test(video.src) && !video.src.includes('://') ? ' — video files are not packed into the site; upload it to a video host and paste its address' : ''));
    }
    if (video.poster == null) problems.push(where + ': poster (the still image shown before playing) is required');
    await checkFile(problems, where, 'poster', video.poster, publicDir, allowLocal, /\.(webp|jpe?g|png)$/);
    await checkFile(problems, where, 'captions', video.captions, publicDir, allowLocal, /\.vtt$/);
    if (video.duration != null && !/^\d{1,2}:[0-5]\d$/.test(video.duration)) problems.push(where + ': duration must look like 1:30');
    text(where, 'label', video.label, 160, true);
    if (name === 'anthem') { text(where, 'title', video.title, 60, true); text(where, 'eyebrow', video.eyebrow, 40); text(where, 'credit', video.credit, 80); text(where, 'line', video.line, 80); text(where, 'subtitle', video.subtitle, 160); }
  }
  if (problems.length) throw Error('Videos cannot be published:\n  - ' + problems.join('\n  - '));
  return config;
}

const asset = value => value && value.includes('://') ? value : '/assets/video/' + value;

function player(video, playLabel) {
  return `<div class="qoq-video__frame">
      <video class="qoq-video__player" src="${esc(video.src)}" poster="${esc(asset(video.poster))}" preload="none" playsinline controls aria-label="${esc(video.label)}">${video.captions ? `
        <track kind="captions" src="${esc(asset(video.captions))}" srclang="en" label="English">` : ''}
        Your browser cannot play this video. <a href="${esc(video.src)}">Open the video</a>.
      </video>
      <button class="qoq-video__play" type="button" aria-label="${esc(playLabel)}" hidden><span class="qoq-video__pill"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>${esc(playLabel.startsWith('Play') ? 'Watch with sound' : 'Play')}</span></button>${video.duration ? `
      <span class="qoq-video__badge" aria-hidden="true">${esc(video.duration)}</span>` : ''}
    </div>`;
}
const follow = config => config.instagram ? `<a class="qoq-video__follow" href="${esc(config.instagram)}" target="_blank" rel="noopener">Follow @${esc(config.instagram.replace(/\/$/, '').split('/').pop())}</a>` : '';

export function renderVideos(config, edition) {
  const out = {};
  const s = config.videos.screening;
  if (s?.src) {
    const time = edition.screening.start.replace(/^(\d+):(\d+)$/, (_, h, m) => (h % 12 || 12) + ':' + m) + '–' + edition.screening.end.replace(/^(\d+):(\d+)$/, (_, h, m) => (h % 12 || 12) + ':' + m) + ' PM';
    const date = new Intl.DateTimeFormat('en-US', {dateStyle: 'long', timeZone: 'UTC'}).format(new Date(edition.screening.date + 'T00:00:00Z'));
    out.screening = `
      <figure class="qoq-video" data-video>
    ${player(s, 'Play the screening announcement with sound')}
        <figcaption class="qoq-video__caption"><strong>Official Screening</strong> · ${esc(date)} · ${esc(time)}<br><span data-screening-venue>Venue to be announced</span>${config.instagram ? ' · ' + follow(config) : ''}</figcaption>
      </figure>`;
  }
  const a = config.videos.anthem;
  if (a?.src) {
    out.anthem = `
<section class="qoq-anthem" aria-labelledby="anthem-title"><div class="pageant-shell qoq-anthem__inner">
  <figure class="qoq-video qoq-video--feature" data-video>
    ${player(a, 'Play the ' + a.title + ' lyric video')}
  </figure>
  <div class="qoq-anthem__meta">
    ${a.eyebrow ? `<p class="eyebrow">${esc(a.eyebrow.toUpperCase())}</p>` : ''}
    <h2 id="anthem-title">${esc(a.title)}</h2>
    ${a.credit ? `<p class="qoq-anthem__credit"><em>Written by</em> ${esc(a.credit)}</p>` : ''}
    ${a.line ? `<span class="qoq-anthem__rule" aria-hidden="true"></span><p class="qoq-anthem__line">${esc(a.line)}</p>` : ''}
    ${a.subtitle ? `<p class="qoq-anthem__sub">${esc(a.subtitle)}</p>` : ''}
    ${follow(config)}
  </div>
</div></section>`;
  }
  return out;
}

export async function videoSections(root, configPath = join(root, 'config/videos.json'), options = {}) {
  let config;
  try { config = JSON.parse(await readFile(configPath, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return {}; throw Error('config/videos.json is not valid JSON: ' + error.message); }
  const edition = JSON.parse(await readFile(join(root, 'config/edition.json'), 'utf8'));
  return renderVideos(await validateVideos(config, join(root, 'public'), options), edition);
}
