import { setupLeadForm } from './lead-form.mjs';
const q=s=>document.querySelector(s),qa=s=>[...document.querySelectorAll(s)];
const stage = q('.film-stage');
if (stage) {
  const film = stage.querySelector('video');
  const poster = stage.querySelector('img');
  const portrait = stage.querySelector('source[data-finished]');
  const portraitLayout = matchMedia(portrait.media);
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const connection = navigator.connection;
  let inView = !('IntersectionObserver' in window);
  let posterReady = false;
  let wantsPlayback = false;
  let finished = false;
  let resumeTime = 0;

  function showFinishedHouse() {
    if (finished) return;
    finished = true;
    film.pause();
    portrait.srcset = portrait.dataset.finished;
    poster.src = poster.dataset.finished;
    // Keep the last video frame visible while the full-quality still decodes.
    const showPoster = () => stage.classList.remove('show-video');
    poster.addEventListener('load', showPoster, {once:true});
    poster.decode().then(showPoster, () => {});
  }

  function syncPlayback() {
    if (finished) return;
    if (reducedMotion.matches || connection?.saveData || ['slow-2g', '2g', '3g'].includes(connection?.effectiveType)) {
      showFinishedHouse();
      return;
    }
    const shouldPlay = posterReady && inView && !document.hidden;
    const source = portraitLayout.matches ? film.dataset.mobile : film.dataset.desktop;
    const changeSource = film.getAttribute('src') !== source;
    if (shouldPlay === wantsPlayback && !(shouldPlay && changeSource)) return;
    wantsPlayback = shouldPlay;
    if (!shouldPlay) {
      film.pause();
      return;
    }
    if (changeSource) {
      if (film.currentTime > 0) resumeTime = film.currentTime;
      stage.classList.remove('show-video');
      film.src = source;
    }
    film.play().catch(error => {
      if (wantsPlayback && error.name !== 'AbortError') showFinishedHouse();
    });
  }

  film.addEventListener('loadedmetadata', () => {
    if (resumeTime > 0) film.currentTime = Math.min(resumeTime, film.duration);
    resumeTime = 0;
  });
  film.addEventListener('playing', () => {
    if (!finished && wantsPlayback) stage.classList.add('show-video');
  });
  film.addEventListener('ended', showFinishedHouse, {once:true});
  film.addEventListener('error', showFinishedHouse, {once:true});
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      syncPlayback();
    }).observe(stage);
  }
  document.addEventListener('visibilitychange', syncPlayback);
  reducedMotion.addEventListener('change', syncPlayback);
  portraitLayout.addEventListener('change', syncPlayback);
  connection?.addEventListener?.('change', syncPlayback);
  syncPlayback();
  if (!finished) {
    poster.decode().catch(() => {}).then(() => {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        posterReady = true;
        syncPlayback();
      }));
    });
  }
}
const more = q('.more-nav');
if (more) {
  document.addEventListener('click', event => {
    if (more.open && !more.contains(event.target)) more.open = false;
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && more.open) {
      more.open = false;
      more.querySelector('summary').focus();
    }
  });
}
if (location.pathname === '/domlider-demo/' && location.hash === '#house-3d') {
  location.replace('/domlider-demo/projects/650769279102/#house-3d');
}
const gallery = q('.project-gallery');
const mainPhoto = gallery?.querySelector('.main-photo');
const thumbs = qa('.project-gallery [data-gallery-src]');
const lightbox = q('#lightbox');
const enlargedImage = lightbox.querySelector('img');
const lightboxNav = lightbox.querySelector('.lightbox-navigation');
let currentSlide = 0;
let opener;

function selectSlide(index) {
  currentSlide = (index + thumbs.length) % thumbs.length;
  const selected = thumbs[currentSlide];
  const src = selected.dataset.gallerySrc;
  const alt = selected.querySelector('img').alt;
  const position = `${currentSlide + 1} из ${thumbs.length}`;
  mainPhoto.dataset.zoom = src;
  mainPhoto.querySelector('img').src = src;
  mainPhoto.querySelector('img').alt = alt;
  thumbs.forEach(thumb => thumb.setAttribute('aria-pressed', String(thumb === selected)));
  gallery.querySelector('[data-gallery-status]').textContent = `Изображение ${position}`;

  const strip = selected.parentElement;
  const picture = selected.getBoundingClientRect();
  const visible = strip.getBoundingClientRect();
  if (picture.left < visible.left) strip.scrollLeft += picture.left - visible.left;
  if (picture.right > visible.right) strip.scrollLeft += picture.right - visible.right;
  if (!lightboxNav.hidden) {
    enlargedImage.src = src;
    enlargedImage.alt = alt;
    lightbox.querySelector('.lightbox-count').textContent = position;
  }
}

function swipePhotos(surface) {
  let start;
  surface.addEventListener('touchstart', event => {
    const canSwipe = surface !== enlargedImage || !lightboxNav.hidden;
    start = canSwipe && event.touches.length === 1 ? event.touches[0] : null;
  }, {passive:true});
  surface.addEventListener('touchcancel', () => { start = null; });
  surface.addEventListener('touchmove', event => {
    if (!start || !event.cancelable || event.touches.length !== 1) return;
    const dx = Math.abs(event.touches[0].clientX - start.clientX);
    const dy = Math.abs(event.touches[0].clientY - start.clientY);
    // Let the browser scroll vertically. The gallery owns horizontal drags.
    if (dx > 8 && dx > dy * 1.5) event.preventDefault();
  }, {passive:false});
  surface.addEventListener('touchend', event => {
    if (!start) return;
    const end = event.changedTouches[0];
    const dx = end.clientX - start.clientX;
    const dy = end.clientY - start.clientY;
    start = null;
    if (Math.abs(dx) < 44 || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
    event.preventDefault();
    selectSlide(currentSlide + (dx < 0 ? 1 : -1));
  }, {passive:false});
}

function galleryKeys(event) {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  if (thumbs.length < 2 || (lightbox.open && lightboxNav.hidden)) return;
  event.preventDefault();
  selectSlide(currentSlide + (event.key === 'ArrowRight' ? 1 : -1));
  if (event.target.closest('[data-gallery-src]')) thumbs[currentSlide].focus({preventScroll:true});
}

thumbs.forEach((thumb, i) => thumb.addEventListener('click', () => selectSlide(i)));
qa('[data-gallery-step]').forEach(button => {
  button.addEventListener('click', () => selectSlide(currentSlide + Number(button.dataset.galleryStep)));
});
if (thumbs.length > 1) {
  swipePhotos(mainPhoto);
  swipePhotos(enlargedImage);
  gallery.addEventListener('keydown', galleryKeys);
  lightbox.addEventListener('keydown', galleryKeys);
}
qa('[data-zoom]').forEach(button => button.addEventListener('click', () => {
  opener = button;
  const index = thumbs.findIndex(thumb => thumb.dataset.gallerySrc === button.dataset.zoom);
  lightboxNav.hidden = thumbs.length < 2 || index < 0;
  if (!lightboxNav.hidden) {
    selectSlide(button === mainPhoto ? currentSlide : index);
  } else {
    enlargedImage.src = button.dataset.zoom;
    enlargedImage.alt = button.querySelector('img')?.alt || button.getAttribute('aria-label') || 'Изображение дома';
  }
  lightbox.showModal();
}));
lightbox.querySelector('.lightbox-close').addEventListener('click', () => lightbox.close());
lightbox.addEventListener('click', event => {
  if (event.target === lightbox) lightbox.close();
});
lightbox.addEventListener('close', () => {
  lightboxNav.hidden = true;
  opener?.focus({preventScroll:true});
});
let filter='all';function applyFilters(){const term=(q('#house-search')?.value||'').toLocaleLowerCase('ru');let count=0;qa('#house-list .house-card').forEach(card=>{const a=Number(card.dataset.area);let area=filter==='all'||filter==='small'&&a<90||filter==='medium'&&a>=90&&a<=110||filter==='large'&&a>110;card.hidden=!(area&&card.dataset.title.toLocaleLowerCase('ru').includes(term));if(!card.hidden)count++;});if(q('#result-count'))q('#result-count').textContent=`Найдено: ${count}`;if(q('.empty-state'))q('.empty-state').hidden=count!==0;}
qa('[data-filter]').forEach(b=>b.addEventListener('click',()=>{filter=b.dataset.filter;qa('[data-filter]').forEach(t=>t.setAttribute('aria-pressed',String(t===b)));applyFilters();}));q('#house-search')?.addEventListener('input',applyFilters);
const contact = q('#contact-form');
if (contact) setupLeadForm(contact);
const hero = q('[data-house-viewer]');
if (hero) {
  hero.dataset.mediaMode = '3d';
  const hint = hero.querySelector('.model-hint');
  const note = hero.querySelector('.model-note');
  const reconstructionNote = note.textContent;
  const viewButtons = hero.querySelectorAll('[data-model-view],[data-model-roof],[data-model-walk]');
  const mediaButtons = hero.querySelectorAll('[data-model-media]');
  function media(mode) {
    const isModel = mode === '3d';
    hero.dataset.mediaMode = mode;
    hero.classList.toggle('has-media', !isModel);
    hero.querySelectorAll('[data-media-panel]').forEach(panel => { panel.hidden = panel.dataset.mediaPanel !== mode; });
    mediaButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.modelMedia === mode)));
    if (!isModel) viewButtons.forEach(button => button.setAttribute('aria-pressed', 'false'));
    hint.textContent = isModel ? 'Поверните дом' : hero.querySelector(`[data-model-media="${mode}"]`).textContent;
    note.textContent = isModel ? reconstructionNote : 'Нажмите на изображение, чтобы увеличить';
  }
  mediaButtons.forEach(button => button.addEventListener('click', () => media(button.dataset.modelMedia)));
  viewButtons.forEach(button => button.addEventListener('click', () => media('3d')));
  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    observer.disconnect();
    import('./house-viewer.mjs').then(module => module.mountHouse(hero)).catch(() => {
      hero.querySelector('.model-loading').textContent = 'Не удалось загрузить 3D. Обновите страницу.';
      viewButtons.forEach(button => { button.disabled = true; });
    });
  }, {rootMargin:'120px'});
  observer.observe(hero);
}
