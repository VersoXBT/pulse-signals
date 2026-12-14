"use strict";

const PulseAudio = (() => {
  const rate = 24000;
  const maxSeconds = 5;
  let context;
  let active;
  let bells;
  let generation = 0;
  let migrationGeneration = 0;
  const decodedClips = {};
  const files = new Map();
  const runtime = (globalThis.browser ?? globalThis.chrome)?.runtime;
  const demoBase = runtime?.id ? null : document.currentScript.src;

  function audioContext() { return context ??= new AudioContext(); }

  function bus(ctx) {
    const gain = ctx.createGain();
    gain.connect(ctx.destination);
    return { gain, sources: [] };
  }

  // Retrigger without leaving the preceding sample at a nonzero amplitude.
  // Never enqueue a backlog of alerts when a group of trades arrives together.
  function release(voice) {
    if (!voice) return;
    const now = voice.gain.context.currentTime;
    voice.gain.gain.setTargetAtTime(0, now, .003);
    for (const source of voice.sources) {
      try { source.stop(now + .017); } catch { /* already finished */ }
    }
  }

  function stopMigration() {
    migrationGeneration++;
    release(bells);
    bells = null;
  }

  function stop() {
    generation++;
    release(active);
    active = null;
  }

  // Modal chimes with a short mallet attack and a quieter, detuned overtone.
  function chime(ctx, voice, notes) {
    const now = ctx.currentTime;
    for (const [offset, hz, level, pan] of notes) {
      const start = now + offset;
      const stereo = ctx.createStereoPanner();
      stereo.pan.value = pan;
      stereo.connect(voice.gain);
      for (const [ratio, weight, duration] of [[1, 1, .49], [2.007, .26, .21], [4.12, .09, .084]]) {
        const note = ctx.createOscillator();
        const amp = ctx.createGain();
        note.frequency.setValueAtTime(hz * ratio * 1.012, start);
        note.frequency.exponentialRampToValueAtTime(hz * ratio, start + .026);
        amp.gain.setValueAtTime(0, start);
        amp.gain.linearRampToValueAtTime(level * weight, start + .006);
        amp.gain.exponentialRampToValueAtTime(.00005, start + duration);
        note.connect(amp).connect(stereo);
        note.start(start);
        note.stop(start + duration + .005);
        voice.sources.push(note);
      }
    }
  }

  async function migration() {
    stopMigration();
    const ticket = migrationGeneration;
    const ctx = audioContext();
    await ctx.resume();
    if (ticket !== migrationGeneration) return;
    bells = bus(ctx);
    chime(ctx, bells, [[0, 659.25, .156, -.18], [.078, 987.77, .15, .16], [.16, 1318.51, .117, 0]]);
  }

  function load(ctx, preset) {
    const { file, boostDb = 0 } = PulseSettings.sounds[preset];
    let task = files.get(file);
    if (!task) {
      const path = "sounds/" + file;
      task = fetch(demoBase ? new URL(path, demoBase) : runtime.getURL(path)).then(async response => {
        if (!response.ok) throw new Error("Missing cue");
        const buffer = await ctx.decodeAudioData(await response.arrayBuffer());
        // The older arcade samples are much quieter than the studio mix.
        // Match their levels once on decode and round only isolated high peaks.
        if (boostDb) {
          const gain = 10 ** (boostDb / 20);
          for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
            const data = buffer.getChannelData(channel);
            for (let i = 0; i < data.length; i++) {
              const x = data[i] * gain;
              data[i] = Math.abs(x) < .57 ? x :
                Math.sign(x) * (.57 + .30 * Math.tanh((Math.abs(x) - .57) / .30));
            }
          }
        }
        return buffer;
      });
      task.catch(() => { if (files.get(file) === task) files.delete(file); });
    }
    files.delete(file);
    files.set(file, task);
    if (files.size > 4) files.delete(files.keys().next().value);
    return task;
  }

  async function play(clip, side = "buy", preset = "tone") {
    stop();
    const ticket = generation;
    const ctx = audioContext();
    const file = Object.hasOwn(PulseSettings.sounds, preset) && PulseSettings.sounds[preset].file;
    let decoded;
    if (file) decoded = load(ctx, preset);
    else if (preset === "custom" && clip?.data) {
      if (typeof clip.data !== "string" || clip.data.length > 321000) throw new Error("Invalid clip");
      if (clip.data !== decodedClips[side]?.data) {
        const bytes = Uint8Array.from(atob(clip.data), char => char.charCodeAt(0));
        decodedClips[side] = { data: clip.data, buffer: ctx.decodeAudioData(bytes.buffer) };
      }
      decoded = decodedClips[side].buffer;
    }
    const [buffer] = await Promise.all([decoded, ctx.resume()]);
    if (ticket !== generation) return;
    active = bus(ctx);
    if (!buffer) {
      chime(ctx, active, side === "sell"
        ? [[0, 587.33, .176, .17], [.084, 440, .149, -.16], [.1, 220, .107, 0]]
        : [[0, 523.25, .173, -.17], [.077, 783.99, .159, .16], [.092, 392, .105, 0]]);
      return;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const envelope = ctx.createGain();
    const now = ctx.currentTime;
    const duration = Math.min(maxSeconds, buffer.duration);
    const edge = Math.min(.003, duration / 3);
    // Keep the original voice WAVs untouched. Match their louder recordings at playback.
    const level = file ? (file.endsWith(".wav") ? .44 : .70) : 1;
    envelope.gain.setValueAtTime(0, now);
    envelope.gain.linearRampToValueAtTime(level, now + edge);
    envelope.gain.setValueAtTime(level, now + duration - edge);
    envelope.gain.linearRampToValueAtTime(0, now + duration);
    source.connect(envelope).connect(active.gain);
    source.start(now, 0, duration);
    active.sources.push(source);
  }


  async function trim(buffer, offset) {
    const frames = Math.min(maxSeconds * rate, Math.max(1, Math.round((buffer.duration - offset) * rate)));
    const offline = new OfflineAudioContext(1, frames, rate);
    const source = offline.createBufferSource();
    const gain = offline.createGain();
    const end = frames / rate;
    const fade = Math.min(0.005, end / 3);
    source.buffer = buffer;
    source.connect(gain).connect(offline.destination);
    gain.gain.setValueAtTime(0, 0);
    gain.gain.linearRampToValueAtTime(1, fade);
    gain.gain.setValueAtTime(1, end - fade);
    gain.gain.linearRampToValueAtTime(0, end);
    source.start(0, offset);
    const samples = (await offline.startRendering()).getChannelData(0);
    const bytes = new Uint8Array(44 + samples.length * 2);
    const view = new DataView(bytes.buffer);
    const label = (at, str) => bytes.set(new TextEncoder().encode(str), at);
    label(0, "RIFF"); view.setUint32(4, bytes.length - 8, true);
    label(8, "WAVE"); label(12, "fmt "); view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true);
    view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    label(36, "data"); view.setUint32(40, samples.length * 2, true);
    for (let i = 0; i < samples.length; i++) {
      const sample = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(44 + i * 2, Math.round(sample * (sample < 0 ? 32768 : 32767)), true);
    }
    let binary = "";
    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return { data: btoa(binary), seconds: end };
  }

  return { play, stop, migration, stopMigration, trim, decode: bytes => audioContext().decodeAudioData(bytes) };
})();
