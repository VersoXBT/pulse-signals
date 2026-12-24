"use strict";

const PulseBadge = (() => {
  const amounts = new Map();
  const runtime = (globalThis.browser ?? globalThis.chrome)?.runtime;
  // In a content script, relative CSS URLs would resolve against the trading site.
  const assetRoot = runtime?.id ? runtime.getURL("motion/") : new URL("motion/", document.currentScript?.src || document.baseURI);

  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

  function span(className, text) {
    const node = document.createElement("span");
    node.className = className;
    node.textContent = text;
    return node;
  }

  // One local, monochrome mark for all Solana alerts, including the previews.
  const svg = "http://www.w3.org/2000/svg";
  const sol = document.createElementNS(svg, "svg");
  sol.setAttribute("class", "apfx-sol");
  sol.setAttribute("viewBox", "0 0 24 20");
  sol.setAttribute("role", "img");
  sol.setAttribute("aria-label", "SOL");
  const bars = document.createElementNS(svg, "path");
  bars.setAttribute("d", "M5 0H24L19 5H0Z M0 7.5H19L24 12.5H5Z M5 15H24L19 20H0Z");
  sol.append(bars);

  function amount(trade, lang = "en") {
    if (!amounts.has(lang)) amounts.set(lang, new Intl.NumberFormat(lang, { maximumSignificantDigits: 4 }));
    const value = amounts.get(lang).format(trade.amount);
    const node = span("apfx-amount", value);
    if (trade.chain === "sol") node.append(sol.cloneNode(true));
    else node.append(" ETH");
    return node;
  }

  function place(overlay, { x, y, scale }) {
    overlay.style.setProperty("--apfx-x", x);
    overlay.style.setProperty("--apfx-y", y);
    overlay.style.setProperty("--apfx-zoom", scale / 100);
  }

  function kolAvatar(avatar, trade) {
    if (!trade.wallet || typeof PulsePortraits === "undefined") return;
    PulsePortraits.apply(avatar, trade.wallet, trade);
    // The platform is keyed by address even when the portrait is unavailable.
    function addMark(source) {
      const mark = source && globalThis.PulseKolIcons?.create(source);
      if (mark) avatar.append(mark);
    }
    const source = PulsePortraits.sourceFor?.(trade.wallet, value => {
      // A new fill or a recycled card may have removed this alert while loading.
      if (avatar.isConnected) addMark(value);
    });
    if (source) addMark(source);
  }

  function layer(trade, options, { demo = false, busy = false } = {}) {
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
    // Only new alerts in a burst share decorative motion. Leave the
    // selected entry effect, previews and explicit motion settings alone.
    if (busy && !demo && !reduced && !options.fullMotion && (effect === "echo" || effect === "fade")) {
      overlay.setAttribute("data-apfx-busy", "");
    }
    const scene = span("apfx-scene", "");
    const dock = span("apfx-dock", "");
    const motion = PulseSettings.effects.motionFX.includes(effect);
    if (!motion || !reduced) {
      const detail = span(motion ? "apfx-motion" : "apfx-ornament", "");
      if (effect === "spill" || effect === "scatter") {
        const side = trade.side === "sell" ? "sell" : "buy";
        const sheet = new URL(effect + "-" + side + ".webp", assetRoot);
        detail.style.backgroundImage = 'url("' + sheet.href + '")';
      }
      const count = !motion ? 4 : effect === "edge" || effect === "wave" ? 2 : 0;
      for (let i = 0; i < count; i++) detail.append(document.createElement("i"));
      dock.append(detail);
    }
    const chip = document.createElement("span");
    chip.className = "apfx-chip";
    chip.dataset.side = trade.side;
    chip.dataset.effect = effect;
    const emoji = options.showEmoji && trade.emoji;
    const avatar = span("apfx-avatar", emoji || (trade.side === "buy" ? "BUY" : "SELL"));
    avatar.toggleAttribute("data-fallback", !emoji);
    if (emoji && trade.timestamp === 0 && Number.isInteger(trade.sampleKol)) {
      globalThis.PulseKolIcons?.preview(avatar, trade.sampleKol);
    } else if (emoji && trade.chain === "sol" && trade.presetKol === true && !trade.group) {
      kolAvatar(avatar, trade);
    }
    chip.append(avatar);
    if (options.showName) chip.append(span("apfx-name", trade.name));
    if (options.showAmount && Number.isFinite(trade.amount)) {
      chip.append(amount(trade, options.language));
    }
    if (demo) chip.append(span("apfx-demo-label", PulseSettings.cardText(options.language, "test")));
    dock.append(chip);
    scene.append(dock);
    overlay.append(scene);
    return overlay;
  }

  function example(side, index = side === "buy" ? 0 : 1) {
    const samples = globalThis.PulseKolIcons?.examples;
    const sampleKol = samples ? index % samples.length : undefined;
    return { side, name: samples?.[sampleKol]?.name || "Cented", emoji: "⭐", sampleKol,
      chain: "sol", amount: 1.25, timestamp: 0 };
  }

  return { layer, example, place, amount };
})();
