"use strict";

// Web-only playback adapter. The browser extension keeps using its original
// sprite sheets. Fall back to them here if transparent VP9 is unavailable.
(() => {
  if (!document.createElement("video").canPlayType('video/webm; codecs="vp9"')) return;
  const original = { ...PulseArt };
  const root = document.currentScript.src;
  const pending = new Map(), ready = new Map();
  const frames = { slash: 22, stone: 18, dirt: 18, player: 15, bolt: 28, coins: 35, fireworks: 30,
    whale: 29, phoenix: 34, mimic: 31, blast: 26, flame: 24, portal: 27, frost: 29, glitch: 30,
    confetti: 33, bull: 29, bear: 26, catflight: 31, saucer: 26, sevens: 46, singularity: 29 };

  function canvas() {
    const node = document.createElement("canvas");
    node.className = "apfx-art";
    node.width = 256;
    node.height = 96;
    return node;
  }

  function load(effect) {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    return new Promise((resolve, reject) => {
      const timer = setTimeout(fail, 15000);
      function clear() {
        clearTimeout(timer);
        video.onerror = video.onloadeddata = video.onseeked = null;
      }
      function fail() {
        clear();
        video.removeAttribute("src");
        video.load();
        reject(new Error("Clip unavailable"));
      }
      video.onerror = fail;
      video.onloadeddata = () => { video.currentTime = (frames[effect] ?? 27) / 36; };
      video.onseeked = () => {
        const poster = canvas();
        const ctx = poster.getContext("2d");
        ctx.drawImage(video, 0, 0);
        // Some browsers can decode VP9 but discard its alpha channel.
        if (ctx.getImageData(0, 0, 1, 1).data[3] === 255) return fail();
        clear();
        resolve({ video, poster, run: 0 });
      };
      video.src = new URL("clips/" + effect + ".webm", root);
    });
  }

  PulseArt.prepare = function prepare(effect) {
    if (!PulseSettings.illustrated.has(effect)) return Promise.resolve();
    if (ready.has(effect)) {
      const entry = ready.get(effect);
      ready.delete(effect);
      ready.set(effect, entry);
      return Promise.resolve();
    }
    if (!pending.has(effect)) {
      const request = load(effect).then(entry => {
        ready.set(effect, entry);
        if (ready.size > 3) ready.delete(ready.keys().next().value);
      }).catch(() => original.prepare(effect)).finally(() => pending.delete(effect));
      pending.set(effect, request);
    }
    return pending.get(effect);
  };

  PulseArt.canvas = function render(effect, duration, still, sample) {
    const entry = ready.get(effect);
    if (!entry) return original.canvas(effect, duration, still, sample);
    const { video, poster } = entry;
    const run = ++entry.run;
    const output = canvas(), ctx = output.getContext("2d");
    function paint(source) {
      ctx.clearRect(0, 0, output.width, output.height);
      ctx.drawImage(source, 0, 0);
    }
    video.pause();
    if (still) {
      paint(poster);
      return output;
    }
    const start = performance.now();
    let lastTime = -1;
    function frame() {
      if (run !== entry.run) return;
      if (!output.isConnected || video.ended || performance.now() - start >= duration) {
        video.pause();
        if (output.isConnected && sample) paint(poster);
        return;
      }
      if (!video.seeking && video.readyState >= 2 && lastTime !== video.currentTime) {
        lastTime = video.currentTime;
        paint(video);
      }
      requestAnimationFrame(frame);
    }
    video.currentTime = 0;
    video.playbackRate = 2000 / duration;
    video.play().then(() => requestAnimationFrame(frame), () => paint(poster));
    return output;
  };
})();
