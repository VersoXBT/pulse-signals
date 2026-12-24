"use strict";

const PulseSettings = (() => {
  const languages = ["en", "fr", "de", "ru"];
  const cardNames = {
    test: ["Test", "Test", "Test", "Тест"],
    group: ["Group", "Groupe", "Gruppe", "Группа"],
    new: ["New launch without repeats", "Nouveau lancement sans copie", "Neuer Start ohne Kopien", "Новый токен без вампов"],
    original: ["First launch with repeats", "Original avec copies", "Original mit Kopien", "Оригинал с вампами"],
    originalText: ["Original", "Original", "Original", "Оригинал"],
    repeat: ["Vamped", "Relance", "Wiederholung", "Вамп"]
  };
  function cardText(language, key) {
    return cardNames[key][languages.indexOf(language)] ?? cardNames[key][0];
  }
  const effects = {
    subtle: ["rise", "fade", "slide", "focus", "echo"],
    motionFX: ["spill", "edge", "wave", "scatter"]
  };
  // Identify the scripts actually executing. An unpacked popup can read new files
  // while getManifest() and the registered content scripts still belong to an older release.
  const version = "1.23.1";
  const devCatalog = Object.freeze({ mains: 17, sides: 19 });
  const sounds = {
    tone: {},
    glass: { file: "glass.mp3", offset: .018 },
    bass: { file: "bass.mp3", boostDb: -5, offset: .012 },
    bell: { file: "bell.mp3", boostDb: 7, offset: .044 },
    whoosh: { file: "whoosh.mp3", boostDb: 3, offset: .047 },
    itsOver: { file: "its-over.mp3", fixedRate: true },
    hit: { file: "mc-hit.mp3", boostDb: 3 }
  };
  const shared = {
    enabled: true, sound: true, fullMotion: false,
    showEmoji: true, showName: true, showAmount: false,
    markLaunches: true, showQuote: true, showTextChanges: true, migrationGlow: true, migrationSound: true, groupAlerts: true,
    devMeter: true
  };
  const meterStyles = ["flow", "pulse", "steps"];
  const sides = ["buy", "sell"];
  // x and y are fractions of the available travel from the default position
  // to each edge. A card with a longer name keeps the same selected anchor.
  const zoom = { min: 50, max: 175 };
  // The preview represents the default free space between audit stats and Buy.
  // Reset returns the live meter to automatic per-row positioning.
  const devHome = Object.freeze({ x: .3, y: .65, scale: 100 });
  function placement(value, home) {
    const axis = (n, fallback = 0) => Number.isFinite(n) ? Math.round(Math.max(-1, Math.min(1, n)) * 1000) / 1000 : fallback;
    return {
      x: axis(value?.x, home?.x), y: axis(value?.y, home?.y),
      scale: Number.isFinite(value?.scale) ? Math.max(zoom.min, Math.min(zoom.max, Math.round(value.scale))) : 100
    };
  }
  const keys = ["settings", "language", "devStyle", "devPlacement", "glowMinK", ...Object.keys(shared), ...sides.flatMap(side =>
    ["effect", "soundPreset", "volume", "durationMs", "placement"].map(field => side + "." + field))];
  // Keep the 1.0/1.1 uploaded file in place as the buy clip.
  const clipKeys = { buy: "clip", sell: "sellClip" };
  const walletKey = (chain, address) => chain + ":" + (chain === "base" ? address.toLowerCase() : address);
  const muted = saved => new Set(Array.isArray(saved.mutedWallets) ? saved.mutedWallets : []);

  function read(stored = {}) {
    const legacy = stored.settings ?? {};
    const result = { ...shared, language: languages.includes(stored.language) ? stored.language : "en" };
    result.devStyle = meterStyles.includes(stored.devStyle) ? stored.devStyle : meterStyles[0];
    result.glowMinK = Number.isFinite(stored.glowMinK) && stored.glowMinK > 0
      ? Math.max(.001, Math.min(1000000, Math.round(stored.glowMinK * 1000) / 1000)) : 21;
    result.devPlacement = placement(stored.devPlacement, devHome);
    for (const key of Object.keys(shared)) {
      const value = stored[key] ?? legacy[key];
      if (typeof value === "boolean") result[key] = value;
    }
    for (const side of sides) {
      const effect = stored[side + ".effect"] ?? legacy.effect;
      // Old single-profile uploads used the buy clip with no explicit preset.
      const legacyBuy = legacy.soundPreset == null || legacy.soundPreset === "custom" ? legacy.soundPreset : "tone";
      const preset = stored[side + ".soundPreset"] ?? (side === "buy" ? legacyBuy : undefined);
      const volume = stored[side + ".volume"];
      const duration = stored[side + ".durationMs"];
      result[side] = {
        placement: placement(stored[side + ".placement"]),
        effect: effects.subtle.includes(effect) || effects.motionFX.includes(effect) ? effect : "focus",
        volume: Number.isFinite(volume) ? Math.min(100, Math.max(0, Math.round(volume))) : 100,
        soundPreset: preset === "custom" || Object.hasOwn(sounds, preset) ? preset :
          side === "buy" && (preset == null || preset === "auto") && stored.clip ? "custom" :
          side === "sell" && (preset == null || preset === "auto") ? "hit" : "tone",
        durationMs: Number.isFinite(duration) ? Math.min(3000, Math.max(0, Math.round(duration))) : 1650
      };
    }
    return result;
  }

  function soundChoice(profile, clip) {
    if (profile.soundPreset === "custom" && clip) return "custom";
    return Object.hasOwn(sounds, profile.soundPreset) ? profile.soundPreset : "tone";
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

  return { languages, cardText, sides, keys, clipKeys, effects, sounds, version, devCatalog, meterStyles, read, soundChoice, watch, walletKey, muted, zoom, placement, devHome };
})();
