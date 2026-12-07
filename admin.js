/* =================================================================
   FORMA ADMIN — Supabase Auth + Database + Storage
   ================================================================= */

// ---------- CONFIG: paste your Supabase values here ----------
const SUPABASE_URL = 'https://lsjfjpjemgrbiazhqors.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_HXxuV10pLfF8ovB0PYGH1g_jgs6til6';
const BUCKET = 'project-images';
const {read: readGallery, write: writeGallery, mediaUrl, projectSummary, reelImages, limit: MAX_GALLERY_IMAGES} = window.FormaGallery;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const videoExtensions = new Map([['video/mp4', 'mp4'], ['video/webm', 'webm']]);
const mediaTypes = {
  mp4: 'video/mp4', webm: 'video/webm',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif',
  webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml', bmp: 'image/bmp'
};
// -------------------------------------------------------------

const sb = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// DOM helpers
const $ = (id) => document.getElementById(id);
const loginView = $('login-view');
const appView = $('app-view');

// In-memory form state for images
let heroUrl = '';            // existing or freshly uploaded hero URL
let galleryBlocks = [];
let homeReel = new Set();
let mediaBusy = false;
const galleryImageCount = () => galleryBlocks.filter(block => block.type === 'image').length;

function setMediaBusy(busy) {
  mediaBusy = busy;
  ['save-btn', 'cancel-btn', 'f-hero-file', 'f-gallery-files', 'preview-project'].forEach(id => { $(id).disabled = busy; });
  document.querySelectorAll('.project-actions button, #gallery-preview :is(button,input,select,textarea), #home-reel-picker input').forEach(el => {
    el.disabled = busy || el.hasAttribute('data-order-edge');
  });
}

// ---------------- AUTH ----------------
async function refreshSession() {
  const { data } = await sb.auth.getSession();
  if (data.session) {
    loginView.classList.add('hidden');
    appView.classList.remove('hidden');
    $('user-email').textContent = data.session.user.email;
    loadProjects();
  } else {
    appView.classList.add('hidden');
    loginView.classList.remove('hidden');
  }
}

$('login-btn').addEventListener('click', async () => {
  $('login-error').textContent = '';
  const email = $('email').value.trim();
  const password = $('password').value;
  if (!email || !password) { $('login-error').textContent = 'Enter email and password.'; return; }
  $('login-btn').disabled = true;
  const { error } = await sb.auth.signInWithPassword({ email, password });
  $('login-btn').disabled = false;
  if (error) { $('login-error').textContent = error.message; return; }
  refreshSession();
});

$('password').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('login-btn').click(); });

$('logout-btn').addEventListener('click', async () => {
  await sb.auth.signOut();
  refreshSession();
});

// ---------------- IMAGE UPLOAD ----------------
function fileExtension(file) {
  return file.name.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase() || '';
}

function contentTypeFor(file) {
  if (file.type && file.type !== 'application/octet-stream') return file.type;
  const extension = fileExtension(file);
  return Object.hasOwn(mediaTypes, extension) ? mediaTypes[extension] : '';
}

async function uploadMedia(file, contentType) {
  const ext = videoExtensions.get(contentType) || fileExtension(file) || 'img';
  const path = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
  const { error } = await sb.storage.from(BUCKET).upload(path, file, { upsert: false, contentType });
  if (error) throw error;
  const { data } = sb.storage.from(BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

$('f-hero-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file || mediaBusy) return;
  const contentType = contentTypeFor(file);
  if (!contentType.startsWith('image/')) { setStatus('Please choose a cover image.'); e.target.value = ''; return; }
  setMediaBusy(true);
  setStatus('Uploading cover image…');
  try {
    heroUrl = await uploadMedia(file, contentType);
    renderHeroPreview();
    renderHomeReelPicker();
    setStatus('Cover uploaded. Save the project to publish it.');
  } catch (err) { setStatus('Upload failed: ' + err.message); }
  finally { e.target.value = ''; setMediaBusy(false); }
});

$('f-gallery-files').addEventListener('change', async (e) => {
  const files = Array.from(e.target.files || []);
  if (!files.length || mediaBusy) return;
  const uploads = files.map(file => {
    const contentType = contentTypeFor(file);
    return {file, contentType, video: videoExtensions.has(contentType)};
  });
  if (uploads.some(({contentType, video}) => !video && !contentType.startsWith('image/'))) {
    setStatus('Choose photos, GIFs, MP4 or WebM files.'); e.target.value = ''; return;
  }
  const newImages = uploads.filter(upload => !upload.video).length;
  const remaining = Math.max(0, MAX_GALLERY_IMAGES - galleryImageCount());
  if (newImages > remaining) {
    setStatus(`You can add up to ${MAX_GALLERY_IMAGES} images or GIFs. ${remaining} slot${remaining === 1 ? '' : 's'} available.`);
    e.target.value = ''; return;
  }
  if (uploads.some(({file, video}) => video && file.size > MAX_VIDEO_BYTES)) {
    setStatus('Choose videos up to 50 MB each.'); e.target.value = ''; return;
  }
  setMediaBusy(true);
  try {
    for (const [i, {file, contentType, video}] of uploads.entries()) {
      setStatus(`Uploading ${i + 1} of ${uploads.length}…`);
      const [url, dimensions] = await Promise.all([uploadMedia(file, contentType), readDimensions(file, video)]);
      galleryBlocks.push({type: video ? 'video' : 'image', url, layout: 'auto', ...dimensions});
      renderGalleryPreview();
    }
    setStatus('Gallery uploaded. Save the project to publish it.');
  } catch (err) { setStatus('Upload failed: ' + err.message + '. Uploaded files are kept in the gallery.'); }
  finally { e.target.value = ''; setMediaBusy(false); }
});

function readDimensions(file, video) {
  return new Promise(resolve => {
    const media = video ? document.createElement('video') : new Image();
    const url = URL.createObjectURL(file);
    const finish = dimensions => {
      clearTimeout(timer);
      media.onload = media.onloadedmetadata = media.onerror = null;
      URL.revokeObjectURL(url);
      resolve(dimensions);
    };
    const timer = setTimeout(() => finish({}), 4000);
    if (video) {
      media.preload = 'metadata';
      media.onloadedmetadata = () => finish({width: media.videoWidth, height: media.videoHeight});
    } else {
      media.onload = () => finish({width: media.naturalWidth, height: media.naturalHeight});
    }
    media.onerror = () => finish({});
    media.src = url;
  });
}

function renderHeroPreview() {
  const el = $('hero-preview');
  if (mediaUrl(heroUrl)) { el.style.backgroundImage = `url(${JSON.stringify(mediaUrl(heroUrl))})`; el.classList.remove('empty'); el.textContent = ''; }
  else { el.style.backgroundImage = ''; el.classList.add('empty'); el.textContent = 'No hero image'; }
}

function renderHomeReelPicker() {
  const picker = $('home-reel-picker');
  const options = reelImages(heroUrl, galleryBlocks);
  const available = new Set(options.map(option => option.url));
  homeReel = new Set([...homeReel].filter(url => available.has(url)));
  if (!options.length) {
    const message = document.createElement('p');
    message.className = 'muted';
    message.textContent = 'Add a cover or gallery image to make a selection.';
    picker.replaceChildren(message);
    return;
  }

  picker.replaceChildren(...options.map(({url, cover, index, width, height}) => {
    const label = document.createElement('label');
    label.className = 'home-reel-pick';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.value = url;
    checkbox.checked = homeReel.has(url);
    checkbox.disabled = mediaBusy;
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) homeReel.add(url);
      else homeReel.delete(url);
    });
    const name = document.createElement('span');
    name.textContent = cover ? 'Cover image' : `Gallery image ${index + 1}`;
    const size = document.createElement('span');
    size.className = 'home-reel-pick-size';
    const thumb = document.createElement('img');
    thumb.alt = '';
    thumb.loading = 'lazy';
    thumb.decoding = 'async';
    const showSize = (w, h) => { if (w && h) size.textContent = `${w} × ${h}`; };
    showSize(width, height);
    if (!width || !height) thumb.addEventListener('load', () => showSize(thumb.naturalWidth, thumb.naturalHeight));
    thumb.src = url;
    label.append(thumb, checkbox, name, size);
    return label;
  }));
}

function renderGalleryPreview() {
  const el = $('gallery-preview');
  const images = galleryImageCount();
  const videos = galleryBlocks.length - images;
  $('gallery-count').textContent = `${images} / ${MAX_GALLERY_IMAGES} images or GIFs` +
    (videos ? ` · ${videos} video${videos === 1 ? '' : 's'}` : '');
  el.replaceChildren(...galleryBlocks.map((block, index) => {
    const item = document.createElement('li');
    item.className = 'gallery-block';
    const header = document.createElement('div');
    header.className = 'gallery-block-head';
    const title = document.createElement('span');
    title.className = 'gallery-block-title';
    const isVideo = block.type === 'video';
    const kind = isVideo ? 'Video' : /\.gif(?:[?#]|$)/i.test(block.url) ? 'GIF' : 'Image';
    const updateTitle = () => {
      const dimensions = block.width && block.height ? ` · ${block.width} × ${block.height}` : '';
      title.textContent = `${kind} · ${index + 1}${dimensions}`;
    };
    const media = document.createElement(isVideo ? 'video' : 'img');
    if (isVideo) {
      media.muted = true;
      media.preload = 'metadata';
      media.setAttribute('aria-hidden', 'true');
      media.addEventListener('loadedmetadata', () => {
        block.width ||= media.videoWidth || undefined;
        block.height ||= media.videoHeight || undefined;
        updateTitle();
      }, {once: true});
    } else {
      media.alt = '';
      media.loading = 'lazy';
      media.addEventListener('load', () => {
        block.width ||= media.naturalWidth || undefined;
        block.height ||= media.naturalHeight || undefined;
        updateTitle();
      }, {once: true});
    }
    media.src = mediaUrl(block.url);
    updateTitle();
    header.append(media, title);
    for (const [label, action, edge] of [
      ['↑', 'Move up', index === 0],
      ['↓', 'Move down', index === galleryBlocks.length - 1],
      ['×', 'Remove', false]
    ]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn-mini';
      button.dataset.action = action;
      button.setAttribute('aria-label', `${action} ${kind.toLowerCase()} ${index + 1}`);
      button.title = action;
      button.textContent = label;
      button.disabled = mediaBusy || edge;
      if (edge) button.setAttribute('data-order-edge', '');
      button.addEventListener('click', () => moveBlock(index, action));
      header.append(button);
    }
    item.append(header);
    const controls = document.createElement('div');
    const layout = document.createElement('select');
    for (const [value, label] of [['auto', 'Auto'], ['wide', 'Full row'], ['pair', 'Pair']]) {
      layout.add(new Option(label, value));
    }
    bindBlockField(controls, layout, 'Layout', block, 'layout', index);
    if (!isVideo) {
      const input = document.createElement('input');
      input.type = 'text';
      input.maxLength = 600;
      bindBlockField(controls, input, 'Image description (alt text)', block, 'alt', index);
    }
    item.append(controls);
    return item;
  }));
  renderHomeReelPicker();
}

function bindBlockField(container, field, label, block, key, index) {
  field.id = `gallery-${index}-${key}`;
  field.value = block[key] || '';
  field.disabled = mediaBusy;
  const heading = document.createElement('label');
  heading.htmlFor = field.id;
  heading.textContent = label;
  field.addEventListener('input', () => { block[key] = field.value; });
  container.append(heading, field);
}

function moveBlock(index, action) {
  if (mediaBusy) return;
  const [block] = galleryBlocks.splice(index, 1);
  let destination = Math.min(index, galleryBlocks.length - 1);
  if (action !== 'Remove') {
    destination = action === 'Move up' ? index - 1 : index + 1;
    galleryBlocks.splice(destination, 0, block);
  }
  renderGalleryPreview();
  const buttons = $('gallery-preview').children[destination]?.querySelectorAll('button:not(:disabled)');
  (Array.from(buttons || []).find(button => button.dataset.action === action) || buttons?.[0] || $('f-gallery-files')).focus();
}

// ---------------- CRUD ----------------
async function loadProjects() {
  const { data, error } = await sb.from('projects')
    .select('*').order('sort_order', { ascending: true }).order('created_at', { ascending: true });
  if (error) { setStatus('Load error: ' + error.message); return; }
  renderList(data || []);
}

function renderList(items) {
  window._projects = items;
  $('count').textContent = items.length;
  const list = $('project-list');
  if (!items.length) { list.innerHTML = '<div class="empty-state">No projects yet. Add one on the left.</div>'; return; }
  list.innerHTML = items.map((p) => {
    const cover = mediaUrl(p.hero_url);
    const thumb = cover
      ? `style="background-image:url(${escapeHtml(JSON.stringify(cover))})"`
      : `style="background:linear-gradient(135deg,#FF6B35,#C2185B)"`;
    const featured = p.featured ? '<span class="badge">Homepage</span>' : '';
    const {blocks} = readGallery(p.gallery);
    const galCount = blocks.filter(block => block.type === 'image').length;
    const videoCount = blocks.length - galCount;
    return `<div class="project-item">
        <div class="project-thumb" ${thumb}></div>
        <div class="project-meta">
          <div class="t">${escapeHtml(p.title)}${featured}</div>
          <div class="s">${escapeHtml(p.category || '—')} · ${galCount} images or GIFs${videoCount ? ' + ' + videoCount + ' video' + (videoCount === 1 ? '' : 's') : ''} · order ${escapeHtml(p.sort_order)}</div>
        </div>
        <div class="project-actions">
          <button class="btn-mini" data-edit="${escapeHtml(p.id)}">Edit</button>
          <button class="btn-mini btn-del" data-delete="${escapeHtml(p.id)}">Delete</button>
        </div>
      </div>`;
  }).join('');
}

$('project-list').addEventListener('click', event => {
  const button = event.target.closest('button');
  if (button?.dataset.edit) window.editProject(button.dataset.edit);
  if (button?.dataset.delete) {
    const project = window._projects.find(p => String(p.id) === button.dataset.delete);
    if (project) window.deleteProject(project.id, project.title);
  }
});

function projectPayload() {
  const title = $('f-title').value.trim();
  return {
    title,
    category: $('f-category').value.trim(),
    featured: $('f-featured').checked,
    sort_order: parseInt($('f-sort').value, 10) || 0,
    hero_url: heroUrl || null,
    gallery: writeGallery(galleryBlocks, {summary: $('f-summary').value, note: $('f-note').value, homeReel: [...homeReel]}),
    client: $('f-client').value.trim(),
    timeline: $('f-timeline').value.trim(),
  };
}

$('save-btn').addEventListener('click', async () => {
  if (mediaBusy) { setStatus('Please wait for the upload to finish.'); return; }
  if (galleryImageCount() > MAX_GALLERY_IMAGES) { setStatus(`Please keep up to ${MAX_GALLERY_IMAGES} images or GIFs.`); return; }
  const payload = projectPayload();
  if (!payload.title) { setStatus('Title is required.'); return; }
  const editId = $('edit-id').value;
  setMediaBusy(true);
  let error;
  try {
    if (editId) {
      ({ error } = await sb.from('projects').update(payload).eq('id', editId));
    } else {
      // Keep the original columns populated on insert for existing Supabase schemas.
      ({ error } = await sb.from('projects').insert({
        ...payload, challenge: '', strategy: '', solution: '', impact: '', reflection: ''
      }));
    }
  } catch (err) { error = err; }
  finally { setMediaBusy(false); }
  if (error) { setStatus('Save failed: ' + error.message); return; }
  setStatus(editId ? 'Project updated.' : 'Project added.');
  resetForm();
  loadProjects();
});

window.editProject = (id) => {
  if (mediaBusy) return;
  const p = (window._projects || []).find((x) => String(x.id) === String(id));
  if (!p) return;
  $('edit-id').value = p.id;
  $('f-title').value = p.title || '';
  $('f-category').value = p.category || '';
  $('f-featured').checked = !!p.featured;
  $('f-sort').value = p.sort_order || 0;
  heroUrl = p.hero_url || '';
  const {blocks, summary, note, homeReel: savedHomeReel = []} = readGallery(p.gallery);
  galleryBlocks = blocks;
  homeReel = new Set(savedHomeReel);
  $('f-hero-file').value = ''; $('f-gallery-files').value = '';
  $('f-client').value = p.client || '';
  $('f-timeline').value = p.timeline || '';
  $('f-summary').value = projectSummary(p, summary);
  $('f-note').value = note;
  renderHeroPreview(); renderGalleryPreview();
  $('form-title').textContent = 'Edit project';
  $('save-btn').textContent = 'Save changes';
  $('cancel-btn').classList.remove('hidden');
  window.scrollTo({ top: 0, behavior: 'smooth' });
};

window.deleteProject = async (id, title) => {
  if (mediaBusy) return;
  if (!confirm(`Delete "${title}"? This cannot be undone.`)) return;
  const { error } = await sb.from('projects').delete().eq('id', id);
  if (error) { setStatus('Delete failed: ' + error.message); return; }
  setStatus('Project deleted.');
  loadProjects();
};

$('cancel-btn').addEventListener('click', resetForm);

function resetForm() {
  if (mediaBusy) return;
  $('edit-id').value = '';
  $('f-title').value = '';
  $('f-category').value = '';
  $('f-featured').checked = false;
  $('f-sort').value = '0';
  heroUrl = '';
  galleryBlocks = [];
  homeReel = new Set();
  $('f-hero-file').value = '';
  $('f-gallery-files').value = '';
  $('f-client').value = '';
  $('f-timeline').value = '';
  $('f-summary').value = '';
  $('f-note').value = '';
  renderHeroPreview(); renderGalleryPreview();
  $('form-title').textContent = 'Add project';
  $('save-btn').textContent = 'Add project';
  $('cancel-btn').classList.add('hidden');
}

const previewDialog = $('preview-dialog');
const previewFrame = $('preview-frame');
$('preview-project').addEventListener('click', () => {
  previewDialog.showModal();
  previewFrame.src = '/work?forma-preview=1';
});
$('preview-size').addEventListener('change', event => { previewFrame.dataset.size = event.target.value; });
previewDialog.addEventListener('close', () => { previewFrame.removeAttribute('src'); });
window.addEventListener('message', event => {
  if (!previewDialog.open || event.origin !== location.origin || event.source !== previewFrame.contentWindow ||
      event.data?.type !== 'forma-preview-ready') return;
  const project = projectPayload();
  project.title ||= 'Untitled project';
  previewFrame.contentWindow.postMessage({type: 'forma-project-preview', project}, location.origin);
});

// ---------------- utils ----------------
function setStatus(msg) { $('form-status').textContent = msg; }
function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// init
if (SUPABASE_URL.indexOf('YOUR-PROJECT') !== -1) {
  $('login-error') && ($('login-error').textContent = 'Add your Supabase URL and anon key in admin.js first.');
}
refreshSession();
