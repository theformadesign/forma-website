(function () {
  'use strict';
  const {read, mediaUrl, limit} = window.FormaGallery;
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

  const reveal = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      if (!motion.matches) entry.target.classList.add('case-arrived');
      reveal.unobserve(entry.target);
    }
  }, {threshold: 0.02}) : null;

  function showCaseFields(id, p, names) {
    let filled = false;
    for (const name of names) {
      const field = $('pp-' + name);
      const value = String(p[name] || '').trim();
      field.textContent = value;
      field.parentElement.hidden = !value;
      filled ||= !!value;
    }
    $(id).hidden = !filled;
  }

  function layoutGallery(items) {
    const wide = item => item.block.layout === 'wide' ||
      (item.block.layout === 'auto' && (item.block.type === 'text' || item.ratio >= 1.55));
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
        item.node.style.setProperty('--span', item.block.type === 'text' ? '12' : item.ratio < 0.9 ? '7' : '9');
      }
    }
  }

  function renderGallery(p, blocks) {
    const gallery = $('pp-quad-gallery');
    for (const item of gallery.children) reveal?.unobserve(item);
    gallery.replaceChildren();
    let count = 0;
    const items = [];
    for (const block of blocks) {
      if (block.type === 'text') {
        const node = element('div', 'gallery-entry gallery-text');
        if (block.title) node.append(element('h2', '', block.title));
        node.append(element('p', '', block.text));
        items.push({node, block, ratio: 1});
        continue;
      }
      if (++count > limit) continue;
      const node = element('figure', 'gallery-entry gallery-image');
      const img = image(block.url, block.alt || (block.caption ? '' : p.title + ' · gallery image ' + count));
      if (block.width && block.height) {
        img.width = block.width;
        img.height = block.height;
      }
      const item = {node, block, ratio: block.width && block.height ? block.width / block.height : 1.25};
      const measure = () => {
        if (!img.naturalWidth || !img.naturalHeight) return;
        item.ratio = img.naturalWidth / img.naturalHeight;
        layoutGallery(items);
      };
      if (img.complete) queueMicrotask(measure);
      else img.addEventListener('load', measure, {once: true});
      node.append(img);
      if (block.caption) node.append(element('figcaption', '', block.caption));
      items.push(item);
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
    showCaseFields('pp-overview', p, ['challenge', 'strategy', 'client', 'timeline']);
    showCaseFields('pp-editorial', p, ['solution', 'impact', 'reflection']);
    const {blocks, video} = read(p.gallery);
    renderGallery(p, blocks);
    const videoContainer = $('pp-video');
    videoContainer.replaceChildren();
    videoContainer.hidden = !video;
    if (video) {
      const player = element('video');
      player.src = video;
      player.controls = true;
      player.playsInline = true;
      player.preload = 'metadata';
      player.setAttribute('aria-label', p.title + ' project video');
      videoContainer.append(player);
    }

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
