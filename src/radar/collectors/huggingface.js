'use strict';
/**
 * Hugging Face collector: trending models and Spaces (public Hub API, no key).
 * `trendingScore` is Hugging Face's own recent-activity measure; likes and
 * downloads are totals as of now. A Space is an app people can try, so Spaces
 * are the nearest thing to a product launch on this source.
 */
const { makeSignal } = require('../signal');

const API = 'https://huggingface.co/api/';

/** Keep tags that describe what the model does; drop languages, regions and file formats. */
function usefulTags(tags, pipelineTag) {
  const noise = /^(region:|license:|dataset:|arxiv:|base_model|endpoints_compatible|autotrain|safetensors|transformers|pytorch|jax|tensorboard|gguf|onnx|text-generation-inference|deploy:|diffusers|vllm|[a-z]{2}$)/i;
  const kept = (Array.isArray(tags) ? tags : []).filter(function (t) { return typeof t === 'string' && !noise.test(t) && !t.includes(':'); });
  return (pipelineTag ? [pipelineTag] : []).concat(kept).slice(0, 8);
}

function modelSignal(meta, m, nowIso) {
  if (!m || !m.id || m.private) return null;
  return makeSignal(meta, {
    category: 'ai-tech',
    kind: 'model',
    identity: ['hf:model:' + m.id, 'url:huggingface.co/' + m.id],
    title: m.id,
    text: m.pipeline_tag ? 'Hugging Face model for ' + m.pipeline_tag : 'Hugging Face model',
    url: 'https://huggingface.co/' + m.id,
    tags: usefulTags(m.tags, m.pipeline_tag),
    metrics: { likes: m.likes, downloads: m.downloads, trendingScore: m.trendingScore },
    facts: { createdAt: m.createdAt, lastModified: m.lastModified, pipelineTag: m.pipeline_tag || '', gated: Boolean(m.gated), author: m.author || '' },
    observedAt: nowIso
  }, nowIso);
}

function spaceSignal(meta, s, nowIso) {
  if (!s || !s.id || s.private) return null;
  return makeSignal(meta, {
    category: 'ai-tech',
    kind: 'space',
    identity: ['hf:space:' + s.id, 'url:huggingface.co/spaces/' + s.id],
    title: s.id,
    text: 'Hugging Face Space (' + (s.sdk || 'app') + ')',
    url: 'https://huggingface.co/spaces/' + s.id,
    tags: usefulTags(s.tags, null).concat(s.sdk ? [s.sdk] : []),
    metrics: { likes: s.likes, trendingScore: s.trendingScore },
    facts: { createdAt: s.createdAt, sdk: s.sdk || '' },
    observedAt: nowIso
  }, nowIso);
}

module.exports = {
  collectors: [{
    id: 'huggingface-trending',
    async collect(ctx) {
      const nowIso = new Date(ctx.now()).toISOString();
      const models = await ctx.http.getJson(API + 'models?sort=trendingScore&direction=-1&limit=30', { budget: 'huggingface' });
      const out = (Array.isArray(models.json) ? models.json : []).map(function (m) { return modelSignal(ctx.meta, m, nowIso); }).filter(Boolean);
      // A failing Spaces call must not discard the models that already arrived.
      try {
        const spaces = await ctx.http.getJson(API + 'spaces?sort=trendingScore&direction=-1&limit=20', { budget: 'huggingface' });
        (Array.isArray(spaces.json) ? spaces.json : []).forEach(function (s) {
          const sig = spaceSignal(ctx.meta, s, nowIso);
          if (sig) out.push(sig);
        });
      } catch (e) { ctx.warn('spaces: ' + e.message); }
      return out;
    }
  }],
  modelSignal, spaceSignal, usefulTags
};
