"use strict";

// The simulator and extension share defaults, badges and audio cues.
(() => {
  const el = id => document.getElementById(id);
  const title = key => PulseMessages.text("en", key);
  const defaults = PulseSettings.read();
  const profiles = {
    buy: { effect: defaults.buy.effect, cue: defaults.buy.soundPreset, volume: defaults.buy.volume, duration: 2 },
    sell: { effect: defaults.sell.effect, cue: defaults.sell.soundPreset, volume: defaults.sell.volume, duration: 1.6 }
  };
  let side = "buy", audible = defaults.sound, previous = null, serial = 0;
  const audio = createPreviewAudio();
  const feed = createDemoFeed(auto => play({ auto }), audio.stop);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const animation = el("animation"), cue = el("cue"), duration = el("duration"), volume = el("volume");
  const result = el("result"), hint = result.textContent;
  const button = el("play"), label = el("play-label");
  let progress, finishTimer;
  const effects = Object.values(PulseSettings.effects).flat();
  let source = "wallet";
  const samples = PulseKolIcons.examples;
  const examples = el("examples");
  for (const node of document.querySelectorAll("[data-profile]")) {
    PulseKolIcons.preview(node, Number(node.dataset.profile), !node.closest("#demo-personal"));
  }
  const sampleButtons = samples.slice(0, 3).map((entry,i) => {
    const option = document.createElement("button");
    option.type = "button";
    const photo = document.createElement("i");
    photo.className = "profile-pic";
    PulseKolIcons.preview(photo, i);
    option.append(photo,entry.name);
    option.onclick = () => { feed.choose(i); setSource("wallet"); play(); };
    examples.append(option);
    return option;
  });

  for (const [group, ids] of Object.entries(PulseSettings.effects)) {
    const section = document.createElement("optgroup");
    section.label = title(group);
    for (const id of ids) section.append(new Option(title(id), id));
    animation.append(section);
  }
  const sequence = el("sample-seq");
  for (const id of Object.keys(PulseSettings.sounds)) cue.add(new Option(title(id), id));
  let audioTicket = 0;
  function silence() {
    audioTicket++;
    audio.stop();
  }
  function listen(preset) {
    silence();
    const ticket = audioTicket;
    delete result.dataset.error;
    audio.play(profiles[side].clip, side, preset, "picker", profiles[side].volume).catch(() => {
      if (ticket === audioTicket) report("Sound unavailable. Check this tab’s audio settings.");
    });
  }
  // Hover is temporary. Neither preview changes the chosen profile or the
  // autoplay switch. Opening either menu pauses automatic trades.
  const effectsMenu = demoPicker(animation, {
    open() { feed.hold(); },
    preview(effect) { play({ trial: effect }); },
    close(cancel) { if (cancel) play({ restore: true }); feed.ready(); }
  });
  const cuesMenu = demoPicker(cue, {
    open() { silence(); feed.hold(); },
    preview: listen, silence,
    close() { silence(); feed.ready(); }
  });
  // A clip belongs to one side in this tab. No storage, URL or network request.
  const input = el("cue-file"), upload = el("cue-upload"), remove = el("cue-remove");
  const clipHint = el("cue-hint");
  function showCue(error = "") {
    const profile = profiles[side];
    let option = cue.querySelector('option[value="custom"]');
    if (profile.clip) {
      if (!option) { option = new Option("", "custom"); cue.add(option); }
      option.text = profile.clip.name;
    } else option?.remove();
    cue.value = profile.cue;
    cuesMenu.sync();
    remove.hidden = !profile.clip;
    clipHint.toggleAttribute("data-error", Boolean(error));
    clipHint.textContent = error || (profile.pending ? "Reading audio…" : profile.clip ?
      "Local clip · " + Number(profile.clip.seconds.toFixed(2)) + " s" : "Upload · first 3 s");
  }
  input.addEventListener("click", silence);
  upload.addEventListener("click", () => input.click());
  input.addEventListener("change", async () => {
    const file = input.files[0];
    input.value = "";
    if (!file) return;
    const target = side, profile = profiles[target];
    const ticket = profile.pending = Symbol();
    showCue();
    let error = "";
    try {
      const clip = await PulseAudio.importClip(file);
      if (profile.pending !== ticket) return;
      PulseAudio.forgetClip(target);
      profile.clip = clip;
      profile.cue = "custom";
    } catch {
      error = file.size > PulseAudio.maxFileBytes ? "Max file size · 24 MB" : "Cannot read audio";
    }
    if (profile.pending !== ticket) return;
    profile.pending = null;
    if (profile !== profiles[side]) return;
    showCue(error);
    if (!error && audible) listen("custom");
  });
  remove.addEventListener("click", () => {
    silence();
    const profile = profiles[side];
    profile.pending = null;
    PulseAudio.forgetClip(side);
    profile.clip = null;
    if (profile.cue === "custom") profile.cue = defaults[side].soundPreset;
    showCue();
    upload.focus({ preventScroll: true });
  });

  function audition() {
    audio.previewFour(profiles[side].clip, side, profiles[side].cue, n => {
      sequence.setAttribute("aria-pressed", String(n > 0));
      sequence.setAttribute("aria-label", sequence.title = n ? "Stop preview" : "Preview four alerts");
      sequence.textContent = n ? n + "/4" : "×4";
    }, () => report("Sound unavailable. Try again."), profiles[side].volume);
  }
  function sound(on) {
    audible = on;
    el("audio").setAttribute("aria-pressed", String(on));
    el("audio").querySelector("span").textContent = on ? "Sound on" : "Sound off";
    el("audio").querySelector("use").setAttribute("href", on ? "#sound" : "#muted");
    if (!on) audio.stop();
  }

  function showDuration() {
    el("duration-value").value = duration.value + " s";
    duration.setAttribute("aria-valuetext", duration.value + (duration.value === "1" ? " second" : " seconds"));
    duration.style.setProperty("--fill", ((duration.valueAsNumber - 0.5) * 40) + "%");
  }

  function showVolume() {
    const text = volume.value + "%";
    el("volume-value").value = text;
    volume.setAttribute("aria-valuetext", text);
    volume.style.setProperty("--fill", text);
  }

  function reflect() {
    for (const action of ["buy", "sell"]) el(action).setAttribute("aria-pressed", String(side === action));
    const profile = profiles[side];
    animation.value = profile.effect;
    showCue();
    animation.querySelector('[value="spill"]').text = title(side === "buy" ? "ink" : "spill");
    effectsMenu.sync();
    duration.value = profile.duration;
    volume.value = profile.volume;
    showVolume();
    el("counter").textContent = (effects.indexOf(profile.effect) + 1) + " / " + effects.length;
    button.setAttribute("aria-label", "Play " + side + " alert");
    resetButton();
    showDuration();
  }

  function resetButton() {
    progress?.cancel();
    delete button.dataset.state;
    label.textContent = button.getAttribute("aria-label");
  }

  function reveal(row) {
    const box = row.getBoundingClientRect();
    // On phones keep the Play button in reach when bringing a card back into view.
    const margin = 12;
    const offset = box.top < margin ? box.top - margin : Math.max(0, box.bottom - innerHeight + margin);
    if (offset) window.scrollBy({ top: offset, behavior: "instant" });
  }

  function report(message) {
    result.dataset.error = "";
    result.textContent = message;
  }

  // Automatic trades alternate sides without changing the controls being edited.
  function play({ auto, initial = false, replay = false, trial, restore = false } = {}) {
    const ticket = ++serial;
    const token = feed.select(!auto, replay);
    const action = auto || side;
    const { duration: seconds, cue: preset } = profiles[action];
    const effect = trial || profiles[action].effect;
    // With reduced motion, only a deliberate press of Play animates the sample.
    const frozen = restore || reduced.matches && !replay;
    const trader = source === "developer" ? token.ticker + " deployer" : samples[token.profile].name;
    const trade = { side: action, name: trader, emoji: source === "developer" ? "🛠️" : "⭐",
      amount: token.amount, chain: "sol" };
    sampleButtons.forEach((option, i) => option.setAttribute("aria-pressed",
      String(i === token.profile && source === "wallet")));
    const options = PulseSettings.read({ [action + ".effect"]: effect, [action + ".durationMs"]: seconds * 1000,
      showAmount: true, fullMotion: replay });
    clearTimeout(finishTimer);
    resetButton();
    result.setAttribute("aria-live", auto ? "off" : "polite");
    delete result.dataset.error;
    if (replay) reveal(token.row);
    if (!trial) feed.ready(auto ? Math.ceil(seconds) + 1 : 7);
    previous?.remove();
    if (replay) {
      button.dataset.state = action;
      label.textContent = "Playing " + action + " · " + token.ticker;
      progress = el("play-progress").animate(
        [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], { duration: seconds * 1000, fill: "forwards" }
      );
    }
    result.dataset.side = action;
    result.dataset.trader = source;
    if (initial) result.textContent = hint;
    else result.replaceChildren("Demo · " + trader + (action === "buy" ? " bought " : " sold ") +
      token.ticker + " · ", PulseBadge.amount(trade));
    const canPlay = !auto || navigator.userActivation?.hasBeenActive;
    if (audible && canPlay && !trial && !restore && !initial && !document.hidden && sequence.getAttribute("aria-pressed") !== "true") {
      audio.play(profiles[action].clip, action, preset, "demo", profiles[action].volume).catch(() => {
        if (ticket === serial) report("Sound unavailable. Check this tab’s audio settings.");
      });
    }
    const layer = PulseBadge.layer(trade, options);
    if (source === "wallet") PulseKolIcons.preview(layer.querySelector(".apfx-avatar"), token.profile);
    layer.toggleAttribute("data-apfx-dev-trade", source === "developer");
    layer.toggleAttribute("data-replay", replay);
    if (frozen) layer.setAttribute("data-still", "");
    else {
      const chip = layer.querySelector(".apfx-chip");
      const finish = event => {
        if (ticket !== serial || (event && (event.target !== chip || event.pseudoElement))) return;
        clearTimeout(finishTimer);
        chip.removeEventListener("animationend", finish);
        layer.setAttribute("data-still", "");
        if (replay) resetButton();
      };
      chip.addEventListener("animationend", finish);
      finishTimer = setTimeout(finish, seconds * 1000 + 150);
    }
    token.row.append(layer);
    previous = layer;
    return token.row;
  }

  const sources = document.querySelectorAll("[data-source]");
  function setSource(value) {
    source = value;
    for (const item of sources) item.setAttribute("aria-pressed", String(item.dataset.source === value));
  }
  for (const item of sources) item.addEventListener("click", () => {
    setSource(item.dataset.source);
    play();
  });
  document.querySelector(".legend").addEventListener("click", () => {
    audio.stop();
    const repeat = feed.showRepeat();
    if (!repeat) return;
    delete result.dataset.error;
    result.setAttribute("aria-live", "polite");
    result.textContent = repeat.ticker + " · Vamped · SOL → " + repeat.quote;
    reveal(repeat.row);
    repeat.row.focus({ preventScroll: true });
  });
  for (const folder of document.querySelectorAll(".folder")) {
    folder.addEventListener("click", () => {
      const items = el(folder.getAttribute("aria-controls"));
      items.hidden = !items.hidden;
      folder.setAttribute("aria-expanded", String(!items.hidden));
    });
  }
  for (const action of ["buy", "sell"]) el(action).addEventListener("click", () => { audio.stop(); side = action; reflect(); play(); });
  for (const [id, delta] of [["prev", -1], ["next", 1]]) {
    el(id).addEventListener("click", () => {
      const current = effects.indexOf(profiles[side].effect);
      profiles[side].effect = effects[(current + delta + effects.length) % effects.length];
      reflect();
      play();
    });
  }
  animation.addEventListener("change", () => { profiles[side].effect = animation.value; reflect(); play(); });
  cue.addEventListener("change", event => {
    profiles[side].pending = null;
    profiles[side].cue = cue.value;
    showCue();
    if (audible || event.detail?.picker) listen(cue.value);
    else silence();
  });
  sequence.addEventListener("click", () => {
    if (sequence.getAttribute("aria-pressed") === "true") audio.stop();
    else audition();
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden) audio.stop(); });
  volume.addEventListener("input", () => {
    profiles[side].volume = volume.valueAsNumber;
    showVolume();
    if (!profiles[side].volume) silence();
  });
  volume.addEventListener("change", () => { if (audible && profiles[side].volume) listen(profiles[side].cue); });
  duration.addEventListener("input", () => { profiles[side].duration = duration.valueAsNumber; showDuration(); });
  duration.addEventListener("change", () => play());
  el("audio").addEventListener("click", () => { sound(!audible); if (audible) play(); });
  button.addEventListener("click", () => play({ replay: true }));
  sound(defaults.sound);
  reflect();
  play({ auto: side, initial: true });
})();
