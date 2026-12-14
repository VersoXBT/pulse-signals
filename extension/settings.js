"use strict";

const PulseSettings = (() => {
  const languages = ["en", "fr", "de", "ru"];
  const cardNames = {
    test: ["Test", "Test", "Test", "Тест"],
    group: ["Group", "Groupe", "Gruppe", "Группа"],
    new: ["New launch without repeats", "Nouveau lancement sans copie", "Neuer Start ohne Kopien", "Новый токен без вампов"],
    original: ["First launch with repeats", "Original avec copies", "Original mit Kopien", "Оригинал с вампами"],
    originalText: ["Original", "Original", "Original", "Оригинал"],
    repeat: ["Repeat launch", "Relance", "Wiederholung", "Вамп"]
  };
  function cardText(language, key) {
    return cardNames[key][languages.indexOf(language)] ?? cardNames[key][0];
  }
  const effects = {
    subtle: ["rise", "fade", "slide", "focus", "echo"],
    highlights: ["bull", "bear", "catflight", "saucer", "sevens", "singularity"],
    vivid: ["blast", "flame", "frost", "bolt", "confetti", "portal", "meteor", "fireworks", "glitch", "coins"],
    arcade: ["slash", "stone", "dirt", "player", "mimic"],
    fantasy: ["whale", "phoenix"]
  };
  const illustrated = new Set([...effects.highlights, ...effects.vivid, ...effects.arcade, ...effects.fantasy]);
  // Identify the scripts actually executing. An unpacked popup can read new files
  // while getManifest() and the registered content scripts still belong to an older release.
  const version = "1.12.2";
  const sounds = {
    tone: {},
    aurora: { file: "aurora.mp3", group: "studio" },
    gravity: { file: "gravity.mp3", group: "studio" },
    warp: { file: "warp.mp3", group: "studio" },
    sonar: { file: "sonar.mp3", group: "studio" },
    flight: { file: "flight.mp3", group: "studio" },
    jackpot: { file: "jackpot.mp3", group: "studio" },
    crystal: { file: "crystal.mp3", group: "studio" },
    rewind: { file: "rewind.mp3", group: "studio" },
    impact: { file: "impact.mp3", group: "studio" },
    koto: { file: "koto.mp3", group: "studio" },
    blade: { file: "blade.mp3", group: "cartoon" },
    thunder: { file: "thunder.mp3", group: "cartoon" },
    chest: { file: "chest.mp3", group: "cartoon" },
    dragon: { file: "dragon.mp3", group: "cartoon" },
    knock: { file: "knock.mp3", group: "cartoon" },
    peon: { file: "foreman-en.mp3", group: "voices" },
    peasant: { file: "worker-en.mp3", group: "voices" },
  };
  const defaultSell = "impact";
  const shared = {
    enabled: true, sound: false, fullMotion: false,
    showEmoji: true, showName: true, showAmount: false,
    markLaunches: true, showQuote: true, showTextChanges: true, migrationGlow: true, migrationSound: true, groupAlerts: true
  };
  const sides = ["buy", "sell"];
  // x and y are fractions of the available travel from the default position
  // to each edge. A card with a longer name keeps the same selected anchor.
  const zoom = { min: 50, max: 175 };
  function placement(value) {
    const axis = n => Number.isFinite(n) ? Math.round(Math.max(-1, Math.min(1, n)) * 1000) / 1000 : 0;
    return {
      x: axis(value?.x), y: axis(value?.y),
      scale: Number.isFinite(value?.scale) ? Math.max(zoom.min, Math.min(zoom.max, Math.round(value.scale))) : 100
    };
  }
  const keys = ["settings", "language", ...Object.keys(shared), ...sides.flatMap(side =>
    ["effect", "soundPreset", "durationMs", "placement"].map(field => side + "." + field))];
  // Keep the 1.0/1.1 uploaded file in place as the buy clip.
  const clipKeys = { buy: "clip", sell: "sellClip" };
  const walletKey = (chain, address) => chain + ":" + (chain === "base" ? address.toLowerCase() : address);
  const muted = saved => new Set(Array.isArray(saved.mutedWallets) ? saved.mutedWallets : []);

  function read(stored = {}) {
    const legacy = stored.settings ?? {};
    const result = { ...shared, language: languages.includes(stored.language) ? stored.language : "en" };
    for (const key of Object.keys(shared)) {
      const value = stored[key] ?? legacy[key];
      if (typeof value === "boolean") result[key] = value;
    }
    for (const side of sides) {
      const savedEffect = stored[side + ".effect"] ?? legacy.effect;
      const effect = savedEffect === "dragon" ? "phoenix" : savedEffect;
      const buySound = legacy.soundPreset;
      const preset = stored[side + ".soundPreset"] ?? (side === "buy" ? buySound : defaultSell);
      const duration = stored[side + ".durationMs"];
      result[side] = {
        placement: placement(stored[side + ".placement"]),
        effect: Object.values(effects).some(group => group.includes(effect)) ? effect : (side === "buy" ? "echo" : "bear"),
        soundPreset: preset === "custom" || Object.hasOwn(sounds, preset) ? preset : "auto",
        durationMs: Number.isFinite(duration) ? Math.min(3000, Math.max(0, Math.round(duration))) : 1650
      };
    }
    return result;
  }

  function soundChoice(profile, clip) {
    return Object.hasOwn(sounds, profile.soundPreset) ? profile.soundPreset : clip ? "custom" : "tone";
  }

  // Subscribe before the first read so an in-flight settings change wins over that snapshot.
  function watch(keysToRead, update) {
    const storage = (globalThis.browser ?? chrome).storage;
    const wanted = new Set(keysToRead);
    let values = {};
    let ready = false;
    storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      const changed = Object.keys(changes).filter(key => wanted.has(key));
      if (!changed.length) return;
      for (const key of changed) values[key] = changes[key].newValue;
      if (ready) update(values, changed);
    });
    return storage.local.get(keysToRead).then(saved => {
      values = { ...saved, ...values };
      ready = true;
      update(values, []);
    });
  }

  return { languages, cardText, sides, keys, clipKeys, effects, illustrated, sounds, defaultSell, version, read, soundChoice, watch, walletKey, muted, zoom, placement };
})();
