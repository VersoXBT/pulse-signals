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
  const feed = createDemoFeed(play);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const animation = el("animation"), cue = el("cue"), duration = el("duration");
  const hint = el("result").textContent;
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
    el("play").querySelector("span").textContent = "Play " + side + " alert";
    showDuration();
  }

  // Automatic trades alternate sides without changing the controls being edited.
  async function play(automaticSide, initial = false) {
    const ticket = ++serial;
    const token = feed.select(!automaticSide);
    const action = automaticSide || side;
    const { effect, duration: seconds, cue: preset } = profiles[action];
    const frozen = reduced.matches;
    const trade = { side: action, name: token.wallet, emoji: token.emoji, amount: token.amount, chain: "sol" };
    const options = PulseSettings.read({ [action + ".effect"]: effect, [action + ".durationMs"]: seconds * 1000, showAmount: true });
    el("result").textContent = initial ? hint : token.wallet + (action === "buy" ? " bought " : " sold ") +
      token.ticker + " · " + token.amount + " SOL";
    if (audible && !initial && !document.hidden) PulseAudio.play(null, action, preset).catch(() => {
      if (ticket === serial) { sound(false); el("result").textContent = "Sound unavailable. Try a different cue."; }
    });
    try { await PulseArt.prepare(effect); }
    catch {
      if (ticket === serial) el("result").textContent = "Could not load this animation. Try another effect.";
      return;
    }
    if (ticket !== serial) return;
    previous?.remove();
    const layer = PulseBadge.layer(trade, options, { sample: true, still: frozen });
    if (frozen) layer.setAttribute("data-still", "");
    else layer.querySelector(".apfx-chip").addEventListener("animationend", () => layer.setAttribute("data-still", ""), { once: true });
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
  el("play").addEventListener("click", () => play());
  reflect();
  play(side, true);
})();
