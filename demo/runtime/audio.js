"use strict";

const PulseAudio = (() => {
  const rate = 24000;
  const maxSeconds = 3;
  let context;
  let active;
  let bells;
  let generation = 0;
  let lastCue;
  let series;
  // An unmodified attack followed by five small, non-monotonic variations.
  // The recordings stay intact. Long voice clips and uploads keep their timing.
  const takes = [
    { speed: 1,     gain: 1,    pan: 0,     high: 0 },
    { speed: 1.021, gain: .95,  pan: -.06, high: 1.35 },
    { speed: .984,  gain: .925, pan: .05,  high: -1.65 },
    { speed: 1.028, gain: .98,  pan: .025, high: .8 },
    { speed: .978,  gain: .93,  pan: -.04, high: -1.2 },
    { speed: 1.012, gain: .96,  pan: .06,  high: 1.7 }
  ];
  function nextTake(side, preset, lane, buffer, now) {
    const prior = lastCue;
    const repeated = lane && prior?.lane === lane && prior.side === side &&
      prior.preset === preset && prior.buffer === buffer && now - prior.time < 1250;
    const index = repeated ? (prior.index % (takes.length - 1)) + 1 : 0;
    lastCue = lane ? { side, preset, buffer, lane, time: now, index } : null;
    return takes[index];
  }
  let migrationGeneration = 0;
  const decodedClips = {};
  function forgetClip(side) { delete decodedClips[side]; }
  const files = new Map();
  const runtime = (globalThis.browser ?? globalThis.chrome)?.runtime;
  const demoBase = runtime?.id ? null : document.currentScript.src;

  function audioContext() { return context ??= new AudioContext(); }

  function bus(ctx, take = takes[0], volume = 100) {
    const gain = ctx.createGain();
    gain.gain.value = take.gain * (Number.isFinite(volume) ? Math.min(100, Math.max(0, volume)) / 100 : 1);
    if (take === takes[0]) gain.connect(ctx.destination);
    else {
      const shelf = ctx.createBiquadFilter();
      shelf.type = "highshelf";
      shelf.frequency.value = 1800;
      shelf.gain.value = take.high;
      const stereo = ctx.createStereoPanner();
      stereo.pan.value = take.pan;
      gain.connect(shelf).connect(stereo).connect(ctx.destination);
    }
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
    finishSeries();
    lastCue = null;
    interrupt();
  }

  function interrupt() {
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
        // Match levels once on decode and round only isolated high peaks.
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
    if (files.size > 8) files.delete(files.keys().next().value);
    return task;
  }

  async function play(clip, side = "buy", preset = "tone", lane = null, volume = 100) {
    if (lane !== "audition") finishSeries();
    interrupt();
    if (volume === 0) return 0;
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
    // Advance only after a successful decode. A superseded request is silent.
    const take = nextTake(side, preset, lane, buffer, performance.now());
    active = bus(ctx, take, volume);
    if (!buffer) {
      chime(ctx, active, side === "sell"
        ? [[0, 587.33, .176, .17], [.084, 440, .149, -.16], [.1, 220, .107, 0]]
        : [[0, 523.25, .173, -.17], [.077, 783.99, .159, .16], [.092, 392, .105, 0]]);
      return .6;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const envelope = ctx.createGain();
    const now = ctx.currentTime;
    const cue = file && PulseSettings.sounds[preset];
    const start = cue?.offset ?? 0;
    const speed = cue && !cue.fixedRate ? take.speed : 1;
    source.playbackRate.value = speed;
    // The import limit applies to personal clips. Keep the entire bundled voice line.
    const duration = preset === "custom" ? Math.min(maxSeconds, buffer.duration) : (buffer.duration - start) / speed;
    const edge = Math.min(.003, duration / 3);
    const level = file ? .70 : 1;
    envelope.gain.setValueAtTime(0, now);
    envelope.gain.linearRampToValueAtTime(level, now + edge);
    envelope.gain.setValueAtTime(level, now + duration - edge);
    envelope.gain.linearRampToValueAtTime(0, now + duration);
    source.connect(envelope).connect(active.gain);
    source.start(now, start, duration * speed);
    active.sources.push(source);
    return duration;
  }

  function finishSeries() {
    if (!series) return;
    const current = series;
    series = null;
    clearTimeout(current.timer);
    current.progress(0);
  }

  // Only the preview has a fixed number of triggers. Live cues are event-driven.
  function previewFour(clip, side, preset, progress, onError, volume = 100) {
    stop();
    const current = series = { count: 0, progress };
    async function trigger() {
      if (current !== series) return;
      progress(++current.count);
      try {
        const seconds = await play(clip, side, preset, "audition", volume);
        if (current !== series) return;
        if (current.count < 4) current.timer = setTimeout(trigger, 380);
        else current.timer = setTimeout(finishSeries, seconds * 1000);
      } catch {
        if (current === series) {
          stop();
          onError();
        }
      }
    }
    void trigger();
  }


  async function trim(buffer) {
    const frames = Math.min(maxSeconds * rate, Math.max(1, Math.round(buffer.duration * rate)));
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
    source.start(0);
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

  const maxFileBytes = 24 * 1024 * 1024;

  async function importClip(file) {
    if (!file.size || file.size > maxFileBytes) throw new RangeError("Invalid audio size");
    const buffer = await audioContext().decodeAudioData(await file.arrayBuffer());
    return { ...await trim(buffer), name: file.name.slice(0, 130) };
  }

  return { play, stop, previewFour, migration, stopMigration, importClip, forgetClip, maxFileBytes, maxSeconds };
})();
