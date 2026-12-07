(function () {
  'use strict';
  const {read, mediaUrl, projectSummary, reelImages, isWideReelImage, limit} = window.FormaGallery;
  const config = window.formaProjectsConfig;
  const $ = id => document.getElementById(id);
  const workGrid = $('work-projects-grid');
  const filters = $('work-filters');
  const status = $('work-status');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let projects = [];
  let category = '';
  window.formaProjectsReady = false;
  window.formaDraftPreview = window.parent !== window && new URLSearchParams(location.search).has('forma-preview');

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function image(url, alt, eager = false) {
    const img = element('img');
    img.alt = alt;
    img.loading = eager ? 'eager' : 'lazy';
    img.decoding = 'async';
    if (eager) img.fetchPriority = 'high';
    img.src = url;
    return img;
  }

  function routeLink(link, navigate) {
    link.addEventListener('click', event => {
      if (event.button || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      event.preventDefault();
      navigate();
    });
  }

  function projectLink(p, className) {
    const link = element('a', className);
    link.href = '/work/' + encodeURIComponent(p.id);
    routeLink(link, () => window.formaOpenProject(p.id));
    return link;
  }

  function projectCard(p, index, eager) {
    const link = projectLink(p, 'portfolio-card');
    const frame = element('div', 'portfolio-card-image');
    frame.dataset.tone = index % 3;
    const cover = mediaUrl(p.hero_url);
    if (cover) frame.append(image(cover, '', eager));
    const info = element('div', 'portfolio-card-info');
    const title = element('div');
    title.append(element('h2', '', p.title));
    if (p.category) title.append(element('p', '', p.category));
    const arrow = element('span', 'portfolio-card-arrow', '↗');
    arrow.setAttribute('aria-hidden', 'true');
    info.append(title, arrow);
    link.append(frame, info);
    return link;
  }

  function categoryOf(project) {
    return (project.category || '').trim();
  }

  function renderWork() {
    const matching = category ? projects.filter(p => categoryOf(p).toLowerCase() === category) : projects;
    for (const button of filters.children) {
      button.setAttribute('aria-pressed', String(button.dataset.category === category));
    }
    for (const card of workGrid.children) reveal?.unobserve(card);
    workGrid.replaceChildren(...matching.map((p, index) => {
      const card = projectCard(p, index, index < 2);
      card.style.setProperty('--enter-delay', Math.min(index, 3) * 70 + 'ms');
      if (index < 2) card.classList.add('case-arrived');
      else reveal?.observe(card);
      return card;
    }));
    status.classList.toggle('portfolio-sr', matching.length > 0);
    status.textContent = matching.length
      ? `${matching.length} project${matching.length === 1 ? '' : 's'} shown`
      : 'No projects to show yet.';
  }

  function renderFilters() {
    const options = new Map();
    for (const p of projects) {
      const label = categoryOf(p);
      if (!label) continue;
      const key = label.toLowerCase();
      if (!options.has(key)) options.set(key, {label, count: 0});
      options.get(key).count++;
    }
    filters.hidden = !options.size;
    filters.replaceChildren();
    const allOptions = [['', {label: 'All work', count: projects.length}], ...options];
    for (const [key, {label, count}] of allOptions) {
      const button = element('button', '', label);
      button.type = 'button';
      button.dataset.category = key;
      button.setAttribute('aria-controls', 'work-projects-grid');
      button.append(element('span', '', String(count)));
      button.addEventListener('click', () => {
        if (category === key) return;
        category = key;
        renderWork();
      });
      filters.append(button);
    }
  }

  function renderHome() {
    const home = $('home-highlights-grid');
    const featured = projects.filter(p => p.featured);
    home.replaceChildren(...featured.map((p, index) => {
      const link = projectLink(p, `work-card work-card-${index % 6 + 1}`);
      link.setAttribute('aria-label', 'View project: ' + p.title);
      const bg = element('div', 'work-bg');
      const cover = mediaUrl(p.hero_url);
      bg.style.background = cover ? `center / cover no-repeat url(${JSON.stringify(cover)})` : '';
      const name = element('div', 'work-name');
      const arrow = element('span', 'work-arrow', '→');
      arrow.setAttribute('aria-hidden', 'true');
      name.append(arrow, ' ' + p.title);
      link.append(bg, name);
      return link;
    }));
    home.closest('section').hidden = !featured.length;
  }

  function homeReelFrames() {
    const galleries = projects.map(project => {
      const {blocks, homeReel = []} = read(project.gallery);
      const selected = new Set(homeReel);
      return reelImages(project.hero_url, blocks).map(picture => ({
        ...picture,
        project,
        selected: selected.has(picture.url),
        alt: picture.alt || (picture.cover ? project.title + ' project cover' : project.title)
      }));
    });
    const curated = galleries.some(gallery => gallery.some(frame => frame.selected));
    const eligible = galleries.map(gallery => gallery.filter(frame => curated ? frame.selected :
      !frame.width || !frame.height || isWideReelImage(frame.width, frame.height)));
    const frames = [];
    const seen = new Set();
    const depth = Math.max(0, ...eligible.map(gallery => gallery.length));
    // Show something from each project before returning for its next picture.
    for (let index = 0; index < depth; index++) {
      for (const gallery of eligible) {
        const frame = gallery[index];
        if (!frame || seen.has(frame.url)) continue;
        seen.add(frame.url);
        frames.push(frame);
      }
    }
    return {frames, curated};
  }

  function startHomeReel() {
    const {frames, curated} = homeReelFrames();
    if (!frames.length) return;
    const home = $('page-home');
    const quote = $('home-quote');
    const pin = $('home-quote-pin');
    const reel = $('home-reel');
    const stage = $('home-reel-stage');
    const link = $('home-reel-frame');
    const isGif = frame => /\.gif(?:[?#]|$)/i.test(frame.url);
    const observeViewport = 'IntersectionObserver' in window;
    const clamp = value => Math.max(0, Math.min(1, value));
    let inView = !observeViewport;
    let shown;
    let timer;
    let loading = false;
    let linkFocused = false;
    let scrollPending = false;

    function updateQuote() {
      if (scrollPending || reel.hidden || !home.classList.contains('active')) return;
      scrollPending = true;
      window.requestAnimationFrame(() => {
        scrollPending = false;
        if (reel.hidden || !home.classList.contains('active')) return;
        const styles = window.getComputedStyle(quote);
        const topPadding = parseFloat(styles.paddingTop);
        const travel = quote.clientHeight - pin.offsetHeight - topPadding - parseFloat(styles.paddingBottom);
        const distance = pin.getBoundingClientRect().top - quote.getBoundingClientRect().top - topPadding;
        const progress = travel > 1 ? clamp(distance / travel) : 1;
        const reveal = clamp((progress - .46) / .36);
        quote.style.setProperty('--reel-open', (1 - progress) ** 2);
        quote.style.setProperty('--quote-reveal', reveal);
        quote.style.setProperty('--quote-offset', (1 - reveal) * 15 + 'px');
      });
    }

    function nextFrame() {
      if (motion.matches) return !shown && frames.find(frame => !isGif(frame));
      if (!shown) return frames[0];
      if (linkFocused || frames.length < 2) return;
      return frames[(frames.indexOf(shown) + 1) % frames.length];
    }

    function canShowFrame() {
      return inView && !document.hidden && home.classList.contains('active');
    }

    async function showFrame(frame) {
      loading = true;
      const photo = element('img');
      photo.alt = frame.alt;
      photo.decoding = 'async';
      photo.src = frame.url;
      let skip = false;
      try {
        await photo.decode();
        skip = !curated && !isWideReelImage(photo.naturalWidth, photo.naturalHeight);
        if (!skip && canShowFrame() && nextFrame() === frame) {
          shown = frame;
          const slide = element('span', 'home-reel-slide');
          slide.style.setProperty('--reel-image', `url(${JSON.stringify(frame.url)})`);
          slide.append(photo);
          link.href = '/work/' + encodeURIComponent(frame.project.id);
          link.setAttribute('aria-label', 'View project: ' + frame.project.title);
          const previous = link.lastElementChild;
          if (previous && !motion.matches) link.replaceChildren(previous, slide);
          else link.replaceChildren(slide);
        }
      } catch {
        skip = true;
      } finally {
        if (skip) frames.splice(frames.indexOf(frame), 1);
        loading = false;
        schedule(skip);
      }
    }

    function schedule(skipDelay = false) {
      clearTimeout(timer);
      const next = nextFrame();
      reel.hidden = !shown && !next;
      quote.classList.toggle('has-reel', !reel.hidden);
      if (!next || loading || !canShowFrame()) return;
      if (shown && skipDelay !== true) timer = setTimeout(() => showFrame(next), 1450);
      else showFrame(next);
    }

    routeLink(link, () => shown && window.formaOpenProject(shown.project.id));
    link.addEventListener('focus', () => { linkFocused = true; schedule(); });
    link.addEventListener('blur', () => { linkFocused = false; schedule(); });
    if (observeViewport) {
      new IntersectionObserver(([entry]) => {
        inView = entry.isIntersecting;
        schedule();
      }, {rootMargin: '120px 0px', threshold: .02}).observe(stage);
    }
    document.addEventListener('visibilitychange', schedule);
    document.addEventListener('forma:pagechange', () => { schedule(); updateQuote(); });
    window.addEventListener('scroll', updateQuote, {passive: true});
    window.addEventListener('resize', updateQuote);
    motion.addEventListener?.('change', () => {
      if (motion.matches && shown && isGif(shown)) {
        shown = undefined;
        link.replaceChildren();
        link.removeAttribute('href');
        link.removeAttribute('aria-label');
      }
      schedule();
      updateQuote();
    });
    schedule();
    updateQuote();
  }

  const reveal = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      if (!motion.matches) entry.target.classList.add('case-arrived');
      reveal.unobserve(entry.target);
    }
  }, {threshold: 0.02}) : null;

  function showProjectOverview(project, savedSummary) {
    const summary = projectSummary(project, savedSummary);
    const paragraph = $('pp-summary');
    paragraph.textContent = summary;
    paragraph.hidden = !summary;
    const hasFacts = ['client', 'timeline'].map(name => {
      const field = $('pp-' + name);
      const value = String(project[name] || '').trim();
      field.textContent = value;
      field.parentElement.hidden = !value;
      return Boolean(value);
    }).some(Boolean);
    $('pp-facts').hidden = !hasFacts;
    $('pp-overview').hidden = !summary && !hasFacts;
  }

  function layoutGallery(items) {
    const wide = item => item.block.layout === 'wide' ||
      (item.block.layout === 'auto' && item.ratio >= 1.55);
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const next = items[i + 1];
      item.node.style.setProperty('--start', '1');
      if (wide(item)) {
        item.node.style.setProperty('--span', '12');
      } else if (next && !wide(next)) {
        const span = Math.max(4, Math.min(8, Math.round(12 * item.ratio / (item.ratio + next.ratio))));
        item.node.style.setProperty('--span', span);
        next.node.style.setProperty('--start', span + 1);
        next.node.style.setProperty('--span', 12 - span);
        i++;
      } else {
        item.node.style.setProperty('--span', item.ratio < 0.9 ? '7' : '9');
      }
    }
  }

  function renderGallery(p, blocks) {
    const gallery = $('pp-gallery');
    for (const item of gallery.children) reveal?.unobserve(item);
    gallery.replaceChildren();
    let imageCount = 0;
    let videoCount = 0;
    const items = [];
    for (const block of blocks) {
      const isVideo = block.type === 'video';
      if (!isVideo && ++imageCount > limit) continue;
      const node = element('figure', 'gallery-entry');
      const media = isVideo
        ? element('video')
        : image(block.url, block.alt || p.title + ' · gallery image ' + imageCount);
      const knownSize = block.width && block.height;
      const ratio = knownSize ? block.width / block.height : isVideo ? 16 / 9 : 1.25;
      const item = {node, block, ratio};
      items.push(item);

      if (knownSize) {
        media.width = block.width;
        media.height = block.height;
        if (isVideo) media.style.setProperty('--media-aspect', String(ratio));
      }
      const measure = (width, height) => {
        if (!width || !height || item.ratio === width / height) return;
        item.ratio = width / height;
        layoutGallery(items);
      };
      if (isVideo) {
        media.controls = true;
        media.playsInline = true;
        media.preload = 'metadata';
        media.setAttribute('aria-label', p.title + ' · video ' + ++videoCount);
        media.addEventListener('loadedmetadata', () => measure(media.videoWidth, media.videoHeight), {once: true});
        media.src = block.url;
      } else {
        const measureImage = () => measure(media.naturalWidth, media.naturalHeight);
        if (media.complete) queueMicrotask(measureImage);
        else media.addEventListener('load', measureImage, {once: true});
      }
      node.append(media);
    }
    layoutGallery(items);
    gallery.hidden = !items.length;
    gallery.append(...items.map(item => item.node));
    items.forEach(item => reveal?.observe(item.node));
  }

  function renderProject(p) {
    $('pp-title').textContent = p.title;
    $('pp-category').textContent = p.category || '';
    $('pp-category').hidden = !p.category;
    const hero = $('pp-hero');
    const cover = mediaUrl(p.hero_url);
    hero.replaceChildren();
    if (cover) hero.append(image(cover, p.title + ' project cover', true));
    hero.hidden = !cover;
    const {blocks, summary, note} = read(p.gallery);
    showProjectOverview(p, summary);
    renderGallery(p, blocks);
    $('pp-note-text').textContent = note;
    $('pp-note').hidden = !note;

    const otherProjects = projects.filter(item => item.id !== p.id);
    const related = window.formaDraftPreview ? [] : [
      ...otherProjects.filter(item => categoryOf(item).toLowerCase() === categoryOf(p).toLowerCase()),
      ...otherProjects.filter(item => categoryOf(item).toLowerCase() !== categoryOf(p).toLowerCase())
    ].slice(0, 2);
    $('pp-related').hidden = !related.length;
    $('related-grid').replaceChildren(...related.map((item, index) => {
      const card = projectCard(item, index, false);
      card.querySelector('h2').replaceWith(element('h3', '', item.title));
      return card;
    }));
  }

  window.formaOpenProject = (id, options) => {
    const p = projects.find(item => String(item.id) === String(id));
    if (!p) return false;
    window.showPage('project', {...options, projectId: p.id, title: p.title});
    renderProject(p);
    return true;
  };

  document.querySelectorAll('[data-return-work]').forEach(link => {
    routeLink(link, () => window.showPage('work'));
  });

  async function loadProjects() {
    try {
      const response = await fetch(config.url + '/rest/v1/projects?select=*&order=sort_order.asc,created_at.asc', {
        cache: 'no-store', headers: {apikey: config.key, Authorization: 'Bearer ' + config.key}
      });
      if (!response.ok) throw new Error('Project request returned ' + response.status);
      projects = await response.json();
      window.formaProjectsReady = true;
      renderHome();
      renderFilters();
      renderWork();
      startHomeReel();
      if (/^\/work\//.test(location.pathname)) window.formaReadRoute();
    } catch (error) {
      console.error('[Forma] Projects could not load', error);
      status.textContent = 'Projects could not load. Please refresh to try again.';
      if (/^\/work\//.test(location.pathname)) $('pp-title').textContent = status.textContent;
    }
  }

  if (window.formaDraftPreview) {
    document.body.classList.add('forma-draft-preview');
    document.querySelector('meta[name="robots"]')?.setAttribute('content', 'noindex,nofollow');
    window.showPage('project', {fromHistory: true});
    window.addEventListener('message', event => {
      if (event.origin !== location.origin || event.source !== window.parent || event.data?.type !== 'forma-project-preview') return;
      renderProject(event.data.project);
      window.scrollTo(0, 0);
    });
    window.parent.postMessage({type: 'forma-preview-ready'}, location.origin);
  } else {
    loadProjects();
  }
})();
