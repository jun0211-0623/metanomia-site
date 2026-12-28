// Behaviour confined to the researcher's profile. The shared nav handles language and search.
(function () {
  'use strict';
  const profile = document.querySelector('.researcher-bio');
  if (!profile) return;

  // Only the unbuilt legacy preview needs a local toggle handler.
  const nav = document.getElementById('siteNav');
  const menu = document.getElementById('navToggle');
  if (nav && menu && !nav.classList.contains('c3-nav')) {
    const toggle = open => {
      nav.classList.toggle('is-open', open);
      menu.setAttribute('aria-expanded', String(open));
    };
    menu.addEventListener('click', () => toggle(!nav.classList.contains('is-open')));
    nav.querySelectorAll('.nav__drawer a').forEach(link => link.addEventListener('click', () => toggle(false)));
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && nav.classList.contains('is-open')) {
        toggle(false);
        menu.focus();
      }
    });
  }

  // Keep the icon when a bookseller image fails to load.
  profile.querySelectorAll('.bkimg img').forEach(img => {
    const update = () => img.parentElement.classList.toggle('loaded', img.naturalWidth > 5);
    img.addEventListener('load', update);
    img.addEventListener('error', update);
    if (img.complete) update();
  });

  const books = profile.querySelector('.booklist');
  const trigger = profile.querySelector('.openlist');
  if (books && trigger) {
    const showBooks = () => {
      books.open = true;
      books.querySelector('summary').focus({preventScroll: true});
      books.scrollIntoView({block: 'start'});
    };
    if (location.hash === '#' + books.id) showBooks();
    trigger.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      showBooks();
    });
    window.addEventListener('hashchange', () => {
      if (location.hash === '#' + books.id) showBooks();
    });
  }

  const preview = profile.querySelector('.feature');
  const dialog = profile.querySelector('dialog');
  if (!preview || !dialog || !dialog.showModal) return;
  const video = dialog.querySelector('video');
  const close = dialog.querySelector('button');
  preview.setAttribute('aria-haspopup', 'dialog');
  preview.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    dialog.showModal();
    video.currentTime = 0;
    if (video.textTracks.length) {
      video.textTracks[0].mode = document.documentElement.lang === 'en' ? 'showing' : 'disabled';
    }
    video.play().catch(() => { /* Native controls remain available. */ });
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    video.pause();
    preview.focus({preventScroll: true});
  });
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
})();
