(function () {
  'use strict';
  const marker = 'forma-gallery:v1:';
  const limit = 15;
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

  function read(gallery) {
    const values = Array.isArray(gallery) ? gallery : [];
    const media = values.map(mediaUrl).filter(Boolean);
    const images = media.filter(url => !isVideoUrl(url));
    const video = media.find(isVideoUrl) || '';
    const defaults = () => images.map(url => ({type: 'image', url, layout: 'auto'}));
    const manifest = values.find(value => typeof value === 'string' && value.startsWith(marker));
    if (!manifest) return {blocks: defaults(), video};
    try {
      const entries = JSON.parse(manifest.slice(marker.length));
      if (!Array.isArray(entries)) return {blocks: defaults(), video};
      const blocks = [];
      const used = new Set();
      for (const entry of entries) {
        if (!entry || typeof entry !== 'object') continue;
        const layout = layouts.has(entry.layout) ? entry.layout : 'auto';
        if (Number.isInteger(entry.image) && images[entry.image] && !used.has(entry.image)) {
          used.add(entry.image);
          blocks.push({
            type: 'image', layout, url: images[entry.image],
            caption: typeof entry.caption === 'string' ? entry.caption : '',
            alt: typeof entry.alt === 'string' ? entry.alt : '',
            width: dimension(entry.width), height: dimension(entry.height)
          });
        } else if (typeof entry.text === 'string' && entry.text.trim()) {
          blocks.push({
            type: 'text', layout, text: entry.text,
            title: typeof entry.title === 'string' ? entry.title : ''
          });
        }
      }
      images.forEach((url, index) => {
        if (!used.has(index)) blocks.push({type: 'image', url, layout: 'auto'});
      });
      return {blocks, video};
    } catch {
      return {blocks: defaults(), video};
    }
  }

  function dimension(value) {
    return Number.isInteger(value) && value > 0 ? value : undefined;
  }

  function write(blocks, video) {
    const media = [];
    const entries = [];
    for (const block of blocks) {
      if (block.type === 'image') {
        const image = media.length;
        media.push(block.url);
        entries.push({
          image, layout: block.layout === 'auto' ? undefined : block.layout,
          caption: block.caption?.trim() || undefined, alt: block.alt?.trim() || undefined,
          width: dimension(block.width), height: dimension(block.height)
        });
      } else if (block.text?.trim()) {
        entries.push({title: block.title?.trim() || undefined, text: block.text.trim(), layout: block.layout});
      }
    }
    if (video) media.push(video);
    // Keep media URLs in their original array format. Store layout as one versioned string.
    if (entries.some(entry => Object.keys(entry).some(key => key !== 'image' && entry[key] !== undefined))) {
      media.push(marker + JSON.stringify(entries));
    }
    return media;
  }

  window.FormaGallery = {read, write, mediaUrl, limit};
})();
