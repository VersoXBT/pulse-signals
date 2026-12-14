"use strict";

const PulseBadge = (() => {
  const amounts = new Map();
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

  function span(className, text) {
    const node = document.createElement("span");
    node.className = className;
    node.textContent = text;
    return node;
  }

  function place(overlay, { x, y, scale }) {
    overlay.style.setProperty("--apfx-x", x);
    overlay.style.setProperty("--apfx-y", y);
    overlay.style.setProperty("--apfx-zoom", scale / 100);
  }

  function layer(trade, options, { demo = false, sample = false, still = false } = {}) {
    const { effect, durationMs, placement } = options[trade.side];
    const overlay = document.createElement("div");
    overlay.setAttribute("data-apfx-overlay", "");
    overlay.setAttribute("aria-hidden", "true");
    overlay.dataset.effect = effect;
    overlay.dataset.side = trade.side;
    if (trade.group) overlay.setAttribute("data-apfx-group", "");
    overlay.style.setProperty("--apfx-duration", durationMs + "ms");
    place(overlay, placement);
    if (demo) overlay.setAttribute("data-apfx-demo", "");
    const reduced = reducedMotion.matches && !options.fullMotion && !demo;
    if (reduced) overlay.setAttribute("data-apfx-reduced", "");
    const illustrated = PulseSettings.illustrated.has(effect);
    const scene = span("apfx-scene", "");
    const dock = span("apfx-dock", "");
    if (illustrated) {
      overlay.setAttribute("data-apfx-illustrated", "");
      scene.append(PulseArt.canvas(effect, durationMs, still || reduced, sample));
    } else {
      const detail = span("apfx-ornament", "");
      for (let i = 0; i < 4; i++) detail.append(document.createElement("i"));
      dock.append(detail);
    }
    const chip = document.createElement("span");
    chip.className = "apfx-chip";
    chip.dataset.side = trade.side;
    chip.dataset.effect = effect;
    const emoji = options.showEmoji && trade.emoji;
    const avatar = span("apfx-avatar", emoji || (trade.side === "buy" ? "↑" : "↓"));
    avatar.toggleAttribute("data-direction", Boolean(emoji));
    chip.append(avatar);
    if (options.showName) chip.append(span("apfx-name", trade.name));
    if (options.showAmount && Number.isFinite(trade.amount)) {
      const unit = trade.chain === "sol" ? "SOL" : "ETH";
      const lang = options.language || "en";
      if (!amounts.has(lang)) amounts.set(lang, new Intl.NumberFormat(lang, { maximumSignificantDigits: 4 }));
      chip.append(span("apfx-amount", amounts.get(lang).format(trade.amount) + " " + unit));
    }
    if (demo) chip.append(span("apfx-demo-label", PulseSettings.cardText(options.language, "test")));
    dock.append(chip);
    scene.append(dock);
    overlay.append(scene);
    return overlay;
  }

  function example(side) {
    return { side, name: "Skyfox", emoji: "💙", chain: "sol", amount: 1.25, timestamp: 0 };
  }

  return { layer, example, place };
})();
