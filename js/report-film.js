// Inline controls sit below the artwork so they don't cover the printed captions.
document.querySelectorAll('.report-film').forEach(function (figure) {
  const button = figure.querySelector('.report-film__play');
  const video = figure.querySelector('video');
  const art = figure.querySelector('.article__hero > img');
  if (!button || !video || !art || !video.canPlayType('video/mp4')) return;
  const ko = document.documentElement.lang === 'ko';
  const tr = (a, b) => ko ? a : b;
  const image = art.cloneNode(false);
  image.alt = '';
  image.loading = 'eager';
  button.prepend(image);

  const bar = document.createElement('div');
  bar.className = 'report-film__controls';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', tr('영상 재생 조절', 'Video controls'));
  bar.hidden = true;
  button.parentElement.after(bar);
  const icons = {
    play: 'M6 4L19 12 6 20Z',
    pause: 'M6 4H10V20H6ZM14 4H18V20H14Z',
    sound: 'M3 9H7L12 5V19L7 15H3Z M15 8Q19 12 15 16M18 5Q25 12 18 19',
    silent: 'M3 9H7L12 5V19L7 15H3Z M16 9L22 15M22 9L16 15',
    expand: 'M4 9V4H9M15 4H20V9M20 15V20H15M9 20H4V15'
  };
  function make(kind) {
    const el = document.createElement(kind);
    if (kind === 'button') el.type = 'button';
    bar.append(el);
    return el;
  }
  function icon(el, name, label) {
    if (el.title === label) return;
    el.title = label;
    el.setAttribute('aria-label', label);
    el.innerHTML = '<svg width="21" height="21" aria-hidden="true" viewBox="0 0 24 24"><path d="' +
      icons[name] + '" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" fill="' +
      (name === 'play' || name === 'pause' ? 'currentColor' : 'none') + '"/></svg>';
  }
  const toggle = make('button');
  const seek = make('input');
  seek.type = 'range';
  seek.min = '0';
  seek.max = video.dataset.duration || '0';
  seek.step = '0.1';
  seek.value = '0';
  seek.setAttribute('aria-label', tr('재생 위치', 'Seek'));
  const clock = make('span');
  const volume = make('button');
  const cc = make('button');
  cc.textContent = 'CC';
  cc.title = tr('영어 자막', 'English subtitles');
  cc.setAttribute('aria-label', cc.title);
  const track = video.textTracks[0];
  if (!track) cc.hidden = true;
  const full = make('button');
  if (!video.requestFullscreen && !video.webkitEnterFullscreen) full.hidden = true;
  icon(full, 'expand', tr('전체 화면', 'Full screen'));

  function format(time) {
    return Math.floor(time / 60) + ':' + String(Math.floor(time % 60)).padStart(2, '0');
  }
  function syncTime() {
    if (Number.isFinite(video.duration)) seek.max = String(video.duration);
    seek.value = String(video.currentTime);
    clock.textContent = format(video.currentTime) + ' / ' + format(Math.round(+seek.max));
    seek.setAttribute('aria-valuetext', clock.textContent);
  }
  function sync() {
    const paused = video.paused;
    icon(toggle, paused ? 'play' : 'pause', paused ? tr('재생', 'Play') : tr('일시정지', 'Pause'));
    icon(volume, video.muted ? 'silent' : 'sound', video.muted ? tr('소리 켜기', 'Unmute') : tr('음소거', 'Mute'));
    if (track) cc.setAttribute('aria-pressed', String(track.mode === 'showing'));
    syncTime();
  }
  function cover() {
    const hadFocus = bar.contains(document.activeElement);
    video.tabIndex = -1;
    button.hidden = false;
    bar.hidden = true;
    if (hadFocus) button.focus({preventScroll: true});
  }
  function inline() {
    if (document.fullscreenElement === video || video.webkitDisplayingFullscreen) return;
    video.controls = false;
    button.hidden = true;
    bar.hidden = false;
    sync();
  }
  function nativeControls() {
    video.controls = true;
    video.removeAttribute('tabindex');
    button.hidden = true;
    bar.hidden = true;
  }
  function playOrPause() {
    if (video.paused) video.play().catch(nativeControls);
    else video.pause();
  }
  button.addEventListener('click', function () {
    inline();
    toggle.focus({preventScroll: true});
    video.play().catch(nativeControls);
  });
  toggle.addEventListener('click', playOrPause);
  video.addEventListener('click', function () {
    if (!video.controls) playOrPause();
  });
  seek.addEventListener('input', function () {
    if (video.readyState > 0) video.currentTime = +seek.value;
  });
  volume.addEventListener('click', function () { video.muted = !video.muted; });
  cc.addEventListener('click', function () {
    track.mode = track.mode === 'showing' ? 'disabled' : 'showing';
    sync();
  });
  full.addEventListener('click', async function () {
    nativeControls();
    try {
      if (video.requestFullscreen) await video.requestFullscreen();
      else video.webkitEnterFullscreen();
    } catch (_) { inline(); }
  });
  function back() {
    if (video.ended) cover();
    else inline();
  }
  document.addEventListener('fullscreenchange', function () {
    if (!document.fullscreenElement && video.controls && button.hidden) back();
  });
  video.addEventListener('webkitendfullscreen', back);
  video.addEventListener('loadedmetadata', sync);
  video.addEventListener('timeupdate', syncTime);
  video.addEventListener('volumechange', sync);
  video.addEventListener('pause', sync);
  video.addEventListener('play', inline);
  video.addEventListener('ended', cover);
  video.addEventListener('error', nativeControls);
  if (video.paused && !video.currentTime) cover();
});
