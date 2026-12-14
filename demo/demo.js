"use strict";

// The simulator and extension share defaults, badges, sprites and audio cues.
(() => {
  const el = id => document.getElementById(id);
  const title = key => PulseMessages.text("en", key);
  const defaults = PulseSettings.read();
  const profiles = {
    buy: { effect: defaults.buy.effect, cue: "sonar", duration: 2 },
    sell: { effect: defaults.sell.effect, cue: "impact", duration: 1.6 }
  };
  let side = "buy", audible = false, previous = null, serial = 0;
  const feed = createDemoFeed(auto => play({ auto }));
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const animation = el("animation"), cue = el("cue"), duration = el("duration");
  const result = el("result"), hint = result.textContent;
  const button = el("play"), label = el("play-label");
  let progress, finishTimer;
  const effects = Object.values(PulseSettings.effects).flat();
  const version = PulseSettings.version;
  el("version").textContent = "v" + version;
  el("zip").href = "https://github.com/VersoXBT/pulse-signals/releases/download/v" + version +
    "/axiom-pulse-signals-public-" + version + ".zip";

  for (const [group, ids] of Object.entries(PulseSettings.effects)) {
    const section = document.createElement("optgroup");
    section.label = title(group);
    for (const id of ids) section.append(new Option(title(id), id));
    animation.append(section);
  }
  for (const id of Object.keys(PulseSettings.sounds)) {
    cue.add(new Option(title(PulseMessages.soundKey(id)), id));
  }

  function sound(on) {
    audible = on;
    el("audio").setAttribute("aria-pressed", String(on));
    el("audio").querySelector("span").textContent = on ? "Sound on" : "Sound off";
    el("audio").querySelector("use").setAttribute("href", on ? "#sound" : "#muted");
    if (!on) PulseAudio.stop();
  }

  function showDuration() {
    el("duration-value").value = duration.value + " s";
    duration.style.setProperty("--fill", ((duration.valueAsNumber - 0.5) * 40) + "%");
  }

  function reflect() {
    for (const action of ["buy", "sell"]) el(action).setAttribute("aria-pressed", String(side === action));
    const profile = profiles[side];
    animation.value = profile.effect;
    cue.value = profile.cue;
    duration.value = profile.duration;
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
    if (box.top < 0 || box.bottom > innerHeight) {
      row.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
    }
  }

  function report(message) {
    result.dataset.error = "";
    result.textContent = message;
  }

  async function prepare(effect) {
    let timer;
    try {
      await Promise.race([PulseArt.prepare(effect), new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("Animation timed out")), 90000);
      })]);
    } finally { clearTimeout(timer); }
  }

  // Automatic trades alternate sides without changing the controls being edited.
  async function play({ auto, initial = false, replay = false } = {}) {
    const ticket = ++serial;
    const token = feed.select(!auto, replay);
    const action = auto || side;
    const { effect, duration: seconds, cue: preset } = profiles[action];
    // With reduced motion, only a deliberate press of Play animates the sample.
    const frozen = reduced.matches && !replay;
    const trade = { side: action, name: token.wallet, emoji: token.emoji, amount: token.amount, chain: "sol" };
    const options = PulseSettings.read({ [action + ".effect"]: effect, [action + ".durationMs"]: seconds * 1000,
      showAmount: true, fullMotion: replay });
    clearTimeout(finishTimer);
    resetButton();
    result.setAttribute("aria-live", auto ? "off" : "polite");
    delete result.dataset.error;
    if (replay) {
      reveal(token.row);
      button.dataset.state = "loading";
      label.textContent = "Loading · " + token.ticker;
    }
    // On a slow connection show the trade without waiting for the illustration.
    // Only the most recent request may replace it or change the feed's hold.
    const pending = setTimeout(() => {
      if (ticket !== serial || !token.row.isConnected) return;
      previous?.remove();
      const interim = PulseSettings.read({ [action + ".effect"]: "echo", showAmount: true });
      previous = PulseBadge.layer(trade, interim, { sample: true, still: true });
      previous.setAttribute("data-still", "");
      previous.setAttribute("data-pending", "");
      token.row.append(previous);
      result.textContent = "Loading " + title(effect) + " · " + token.ticker;
      if (!auto) {
        button.dataset.state = "loading";
        label.textContent = "Loading · " + token.ticker;
      }
    }, 140);
    try { await prepare(effect); }
    catch {
      if (ticket === serial) {
        previous?.remove();
        resetButton();
        report("Animation unavailable. Press Play to retry.");
      }
      return;
    } finally {
      clearTimeout(pending);
      if (ticket === serial) feed.ready(auto ? Math.ceil(seconds) + 1 : 7);
    }
    if (ticket !== serial || !token.row.isConnected) return;
    resetButton();
    previous?.remove();
    if (replay) {
      button.dataset.state = action;
      label.textContent = "Playing " + action + " · " + token.ticker;
      progress = el("play-progress").animate(
        [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], { duration: seconds * 1000, fill: "forwards" }
      );
    }
    result.textContent = initial ? hint : token.wallet + (action === "buy" ? " bought " : " sold ") +
      token.ticker + " · " + token.amount + " SOL";
    if (audible && !initial && !document.hidden) PulseAudio.play(null, action, preset).catch(() => {
      if (ticket === serial) { sound(false); report("Sound unavailable. Try a different cue."); }
    });
    const layer = PulseBadge.layer(trade, options, { sample: true, still: frozen });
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
  }

  for (const action of ["buy", "sell"]) el(action).addEventListener("click", () => { side = action; reflect(); play(); });
  for (const [id, delta] of [["prev", -1], ["next", 1]]) {
    el(id).addEventListener("click", () => {
      const current = effects.indexOf(profiles[side].effect);
      profiles[side].effect = effects[(current + delta + effects.length) % effects.length];
      reflect();
      play();
    });
  }
  animation.addEventListener("change", () => { profiles[side].effect = animation.value; reflect(); play(); });
  cue.addEventListener("change", () => { profiles[side].cue = cue.value; sound(true); play(); });
  duration.addEventListener("input", () => { profiles[side].duration = duration.valueAsNumber; showDuration(); });
  duration.addEventListener("change", () => play());
  el("audio").addEventListener("click", () => { sound(!audible); if (audible) play(); });
  button.addEventListener("click", () => play({ replay: true }));
  reflect();
  play({ auto: side, initial: true });
})();
