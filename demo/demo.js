"use strict";

// The simulator uses the same badge renderer, sprites and audio cues as the
// extension. Its only inputs are these fictional trades and local controls.
(() => {
  const el = id => document.getElementById(id);
  const title = key => PulseMessages.text("en", key);
  const tokens = [
    { id: "astra", name: "Astral Picnic", wallet: "Orbit", emoji: "🪐", amount: 0.6,
      age: "12s", cap: "3.4K", change: "+14.3%", graph: "0,26 8,23 14,25 23,16 31,18 39,15 46,18 57,10 62,15 71,11 76,12 88,6 94,8 102,3" },
    { id: "drift", name: "Snowdrift", wallet: "Skyfox", emoji: "🦊", amount: 1.25,
      age: "2m", cap: "17.8K", change: "+38.6%", graph: "0,24 11,24 17,16 22,18 29,14 37,19 44,18 53,21 61,10 67,9 75,13 79,8 86,10 94,2 102,4" },
    { id: "luma", name: "Afterglow", wallet: "Sundae", emoji: "🍧", amount: 2.4,
      age: "7m", cap: "28.2K", change: "−6.2%", graph: "0,8 8,3 16,9 20,6 28,12 38,8 48,15 52,11 63,19 73,16 83,24 92,18 98,23 102,22" }
  ];
  const profiles = {
    buy: { effect: "whale", cue: "sonar", duration: 2 },
    sell: { effect: "bear", cue: "impact", duration: 1.6 }
  };
  let side = "buy", index = 1, audible = false, previous = null, serial = 0;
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

  const cards = tokens.map((token, i) => {
    const row = document.createElement("button");
    row.type = "button";
    row.className = "token";
    row.setAttribute("aria-label", "Try alert on " + token.name);
    const falling = i === 2;
    const color = falling ? "#ff7291" : "#31edbb";
    // All SVG coordinates and labels here are constants from the fixture above.
    row.innerHTML = `
      <img width="66" height="66" src="demo/${token.id}.svg" alt="">
      <span class="pair"><b>${token.id.toUpperCase()}</b><span>${token.name}</span>
        <small><strong>${token.age}</strong>MC $${token.cap}</small></span>
      <span class="trend${falling ? " falling" : ""}">
        <svg viewBox="0 0 102 32" aria-hidden="true">
          <defs><linearGradient id="line${i}" x2="0" y2="1">
            <stop stop-color="${color}" stop-opacity=".32"/><stop offset="1" stop-color="${color}" stop-opacity="0"/>
          </linearGradient></defs>
          <polygon fill="url(#line${i})" points="0,32 ${token.graph} 102,32"/>
          <polyline stroke="${color}" stroke-width="1.8" points="${token.graph}"/>
        </svg><small>${token.change}</small>
      </span>`;
    row.addEventListener("click", () => { index = i; play(); });
    el("rows").append(row);
    return row;
  });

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
    el("play").querySelector("span").textContent = "Replay " + side + " alert";
    showDuration();
  }

  async function play(initial = false) {
    const ticket = ++serial;
    const token = tokens[index];
    const { effect, duration: seconds, cue: preset } = profiles[side];
    const frozen = reduced.matches;
    const trade = { side, name: token.wallet, emoji: token.emoji, amount: token.amount, chain: "sol" };
    const options = PulseSettings.read({ [side + ".effect"]: effect, [side + ".durationMs"]: seconds * 1000, showAmount: true });
    cards.forEach((card, i) => card.setAttribute("aria-pressed", String(index === i)));
    el("result").textContent = initial ? hint : token.wallet + (side === "buy" ? " bought " : " sold ") +
      token.amount + " SOL of " + token.id.toUpperCase() + " · Simulated trade";
    if (audible && !initial) PulseAudio.play(null, side, preset).catch(() => {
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
    cards[index].append(layer);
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
  play(true);
})();
