(function () {
  'use strict';
  const marker = 'forma-gallery:v2:';
  const legacyMarker = 'forma-gallery:v1:';
  const limit = 15;
  const summaryLimit = 500;
  const layouts = new Set(['auto', 'wide', 'pair']);

  function mediaUrl(value) {
    if (typeof value !== 'string') return '';
    try {
      const url = new URL(value);
      return ['https:', 'http:'].includes(url.protocol) ? url.href : '';
    } catch {
      return '';
    }
  }

  function isVideoUrl(url) {
    return /\.(mp4|webm)(?:[?#]|$)/i.test(url);
  }

  function parseManifest(values, prefix) {
    const manifest = values.find(value => typeof value === 'string' && value.startsWith(prefix));
    if (!manifest) return undefined;
    try {
      return JSON.parse(manifest.slice(prefix.length));
    } catch {
      return undefined;
    }
  }

  function dimension(value) {
    return Number.isInteger(value) && value > 0 ? value : undefined;
  }

  function makeBlock(url, entry) {
    return {
      url,
      type: isVideoUrl(url) ? 'video' : 'image',
      layout: layouts.has(entry?.layout) ? entry.layout : 'auto',
      alt: typeof entry?.alt === 'string' && entry.alt.trim() ? entry.alt.trim()
        : typeof entry?.caption === 'string' ? entry.caption : '',
      caption: typeof entry?.caption === 'string' ? entry.caption : undefined,
      width: dimension(entry?.width),
      height: dimension(entry?.height)
    };
  }

  function reelImages(heroUrl, blocks) {
    const cover = mediaUrl(heroUrl);
    const images = cover ? [{url: cover, cover: true}] : [];
    const used = new Set([cover]);
    for (const [index, block] of blocks.entries()) {
      if (block.type !== 'image' || used.has(block.url)) continue;
      used.add(block.url);
      images.push({...block, index});
    }
    return images;
  }

  function reelSelection(urls) {
    return Array.isArray(urls) ? [...new Set(urls.map(mediaUrl).filter(Boolean))] : [];
  }

  function isWideReelImage(width, height) {
    const ratio = width / height;
    return ratio >= 1.65 && ratio <= 2.45;
  }

  function read(gallery) {
    const values = Array.isArray(gallery) ? gallery : [];
    const media = values.map(mediaUrl).filter(Boolean);
    const current = parseManifest(values, marker);
    if (Array.isArray(current?.items)) {
      return {
        blocks: media.map((url, index) => makeBlock(url, current.items[index])),
        summary: typeof current.summary === 'string' ? current.summary : undefined,
        note: typeof current.note === 'string' ? current.note.trim() : '',
        homeReel: reelSelection(current.homeReel)
      };
    }

    const legacy = parseManifest(values, legacyMarker);
    if (!Array.isArray(legacy)) {
      return {blocks: media.map(url => makeBlock(url)), note: ''};
    }
    const images = media.filter(url => !isVideoUrl(url));
    const blocks = [];
    const notes = [];
    const used = new Set();
    for (const entry of legacy) {
      if (!entry || typeof entry !== 'object') continue;
      if (Number.isInteger(entry.image) && images[entry.image] && !used.has(entry.image)) {
        used.add(entry.image);
        blocks.push(makeBlock(images[entry.image], entry));
      } else if (typeof entry.text === 'string' && entry.text.trim()) {
        const heading = typeof entry.title === 'string' ? entry.title.trim() : '';
        notes.push([heading, entry.text.trim()].filter(Boolean).join('\n'));
      }
    }
    images.forEach((url, index) => {
      if (!used.has(index)) blocks.push(makeBlock(url));
    });
    media.filter(isVideoUrl).forEach(url => blocks.push(makeBlock(url)));
    return {blocks, note: notes.join('\n\n')};
  }

  function shortSummary(value) {
    const summary = String(value ?? '').replace(/\s+/g, ' ').trim();
    if (summary.length <= summaryLimit) return summary;
    const excerpt = summary.slice(0, summaryLimit - 1);
    const sentenceEnd = excerpt.match(/^.*[.!?](?=\s|$)/u)?.[0];
    if (sentenceEnd?.length >= 120) return sentenceEnd;
    const lastSpace = excerpt.lastIndexOf(' ');
    return (lastSpace > 0 ? excerpt.slice(0, lastSpace) : excerpt) + '…';
  }

  function projectSummary(project, summary) {
    return shortSummary(summary ?? (project.challenge?.trim() || project.strategy));
  }

  function write(blocks, {summary = '', note = '', homeReel} = {}) {
    const media = [];
    const items = [];
    for (const block of blocks) {
      const url = mediaUrl(block.url);
      if (!url) continue;
      media.push(url);
      items.push({
        layout: block.layout === 'auto' ? undefined : block.layout,
        alt: block.alt?.trim() || undefined,
        caption: block.caption,
        width: dimension(block.width), height: dimension(block.height)
      });
    }
    // Keep gallery entries as strings so both versions use the existing Supabase column.
    const selection = reelSelection(homeReel);
    media.push(marker + JSON.stringify({
      items,
      summary: shortSummary(summary),
      note: note.trim(),
      homeReel: selection.length ? selection : undefined
    }));
    return media;
  }

  window.FormaGallery = {read, write, mediaUrl, projectSummary, reelImages, isWideReelImage, limit, summaryLimit};
})();
