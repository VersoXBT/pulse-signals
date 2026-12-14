"use strict";

const PulseArt = (() => {
  const runtime = (globalThis.browser ?? globalThis.chrome)?.runtime;
  const demoBase = runtime?.id ? null : document.currentScript.src;
  const frames = 72;
  const columns = 9;
  const width = 432;
  const height = 162;
  const posters = { slash: 22, stone: 18, dirt: 18, player: 15, meteor: 34, bolt: 28,
    coins: 35, fireworks: 30, whale: 29, phoenix: 34, mimic: 31, blast: 26, flame: 24,
    portal: 27, frost: 29, glitch: 30, confetti: 33,
    bull: 29, bear: 26, catflight: 31, saucer: 26, sevens: 46, singularity: 29 };
  const sheets = new Map();
  const active = new Set();
  let timer = 0;

  function prepare(effect) {
    if (!PulseSettings.illustrated.has(effect)) return Promise.resolve(null);
    let task = sheets.get(effect);
    if (task) {
      sheets.delete(effect);
    } else {
      const path = "art/" + effect + ".webp";
      task = fetch(demoBase ? new URL(path, demoBase) : runtime.getURL(path)).then(async response => {
        if (!response.ok) throw new Error("Missing effect " + effect);
        const sheet = await createImageBitmap(await response.blob());
        if (sheet.width !== columns * width || sheet.height !== frames / columns * height) {
          throw new Error("Invalid effect " + effect);
        }
        return sheet;
      });
      task.catch(() => { if (sheets.get(effect) === task) sheets.delete(effect); });
    }
    sheets.set(effect, task);
    // Keep only the two most recent scenes decoded, usually buy and sell.
    if (sheets.size > 2) sheets.delete(sheets.keys().next().value);
    return task;
  }

  function paint(entry, frame) {
    if (entry.frame === frame) return;
    entry.frame = frame;
    const ctx = entry.ctx;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(entry.sheet, (frame % columns) * width, Math.floor(frame / columns) * height,
      width, height, 0, 0, width, height);
  }

  // All visible cards share one clock. Only a change of cel paints pixels.
  function advance() {
    const now = performance.now();
    for (const entry of active) {
      if (!entry.ctx.canvas.isConnected) { active.delete(entry); continue; }
      const frame = Math.floor((now - entry.start) * frames / entry.duration);
      if (frame >= frames) {
        if (entry.sample) paint(entry, entry.poster);
        else entry.ctx.clearRect(0, 0, width, height);
        active.delete(entry);
      } else {
        paint(entry, frame);
      }
    }
    timer = active.size ? requestAnimationFrame(advance) : 0;
  }

  function canvas(effect, duration, still, sample) {
    const node = document.createElement("canvas");
    node.className = "apfx-art";
    node.width = width;
    node.height = height;
    const start = performance.now();
    prepare(effect).then(sheet => {
      if (!node.isConnected) return;
      const entry = { ctx: node.getContext("2d"), sheet, duration, start, sample, frame: -1, poster: posters[effect] };
      // On a cold decode, paint immediately. Never spend the last part of a
      // short alert on an already fading frame or hold a card past its expiry.
      const elapsed = performance.now() - start;
      if (still || duration - elapsed < 180) { paint(entry, entry.poster); return; }
      paint(entry, Math.floor(elapsed * frames / duration));
      active.add(entry);
      if (!timer) timer = requestAnimationFrame(advance);
    }).catch(() => { /* The wallet badge is independently rendered. */ });
    return node;
  }

  return { prepare, canvas };
})();
