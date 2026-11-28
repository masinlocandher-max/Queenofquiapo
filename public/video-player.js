// Video players on the public site. Without this script each video still works with its normal controls.
(() => {
  const players = Array.from(document.querySelectorAll('[data-video]'));
  if (!players.length) return;
  const videos = players.map(box => box.querySelector('video'));
  for (const box of players) {
    const video = box.querySelector('video'), play = box.querySelector('.qoq-video__play');
    if (!video || !play) continue;
    video.controls = false; play.hidden = false;
    const start = () => {
      videos.forEach(other => { if (other !== video && !other.paused) other.pause(); });   // one video at a time
      video.muted = false; video.controls = true;
      const attempt = video.play();
      if (attempt && attempt.catch) attempt.catch(() => { box.classList.remove('is-playing'); });
    };
    play.addEventListener('click', start);
    video.addEventListener('play', () => box.classList.add('is-playing'));
    video.addEventListener('pause', () => { if (!video.seeking && !video.ended) box.classList.remove('is-playing'); });
    video.addEventListener('ended', () => {
      box.classList.remove('is-playing'); video.controls = false;
      play.setAttribute('aria-label', play.getAttribute('aria-label').replace(/^Play/, 'Replay'));
      play.querySelector('.qoq-video__pill').lastChild.textContent = 'Watch again';
    });
    // Pause politely when the video scrolls out of view.
    if ('IntersectionObserver' in window) new IntersectionObserver(entries => entries.forEach(e => { if (!e.isIntersecting && !video.paused) video.pause(); }), {threshold: .2}).observe(box);
  }
})();
