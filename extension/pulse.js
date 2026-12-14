(() => {
  "use strict";
  const api = globalThis.browser ?? chrome;
  const rowAttr = "data-pulse-token-address";
  const addresses = { sol: /^[1-9A-HJ-NP-Za-km-z]{32,44}$/, base: /^0x[0-9a-f]{40}$/i };
  const pending = new Map();
  const seen = new Map();
  const activeBadges = new Map();
  const walletPort = document.createElement("span");
  const tabSession = crypto.randomUUID();
  let listRevision = 0;
  let muted = new Set();
  const tradeKey = trade => trade.wallet ? PulseSettings.walletKey(trade.chain, trade.wallet) : null;
  let watchingGroups = false;
  let groupState = "closed";
  let settings = null;
  let route = "";
  let selected = new Set();
  let state = { source: "", chains: [] };
  let running = false;
  let frame = 0;
  let retry = 0;

  const keyOf = (value, chain) => chain === "base" ? value.toLowerCase() : value;
  const onPulse = () => /^(?:\/[a-z]{2}(?:-[a-z]+)?)?\/pulse\/?$/i.test(location.pathname);
  const observe = () => document.dispatchEvent(new CustomEvent("pulse-signals:observe", {
    detail: running ? [...selected].filter(chain => Object.hasOwn(addresses, chain)).join(",") : ""
  }));

  function selectedChains() {
    const params = new URLSearchParams(location.search);
    const chains = params.get("pulseChains") || params.get("chains") || params.get("chain") || "sol";
    return new Set(chains.toLowerCase().split(",").map(chain => chain === "sol-v2" ? "sol" : chain));
  }

  function bindWallets() {
    // Chromium serializes CustomEvent.detail between worlds, losing DOM nodes.
    // relatedTarget preserves the detached node without attaching it to the UI.
    const request = new FocusEvent("pulse-signals:bind", { relatedTarget: walletPort, cancelable: true });
    if (!document.dispatchEvent(request)) {
      document.removeEventListener("pulse-signals:ready", bindWallets);
      if (watchingGroups) watchGroups(true);
    }
  }

  function watchGroups(on) {
    watchingGroups = on;
    walletPort.dispatchEvent(new CustomEvent("watch-activity", { detail: on ? "on" : "off" }));
    if (!on) {
      for (const [id, entry] of pending) if (entry.trade.group) pending.delete(id);
      for (const [row, badge] of activeBadges) if (badge.group) dropBadge(row);
    }
  }

  function walletSnapshot() {
    let rows = null;
    const receiveRows = event => {
      if (typeof event.detail !== "string" || event.detail.length > 8_000_000) return;
      try {
        const data = JSON.parse(event.detail);
        if (!Array.isArray(data)) return;
        rows = data.filter(row => row && selected.has(row.chain) && Object.hasOwn(addresses, row.chain) &&
          typeof row.address === "string" && addresses[row.chain].test(row.address) &&
          typeof row.name === "string" && row.name.length <= 80 && typeof row.emoji === "string" && row.emoji.length <= 32)
          .map(({ chain, address, name, emoji }) => ({ chain, address, name, emoji }));
      } catch { /* Invalid page data. */ }
    };
    walletPort.addEventListener("wallet-rows", receiveRows, { once: true });
    walletPort.dispatchEvent(new Event("read-wallets"));
    walletPort.removeEventListener("wallet-rows", receiveRows);
    return rows;
  }

  function requestPaint() {
    if (running && pending.size && !frame) frame = requestAnimationFrame(paint);
  }

  function dropBadge(row) {
    const active = activeBadges.get(row);
    if (!active) return;
    active.watch.disconnect();
    clearTimeout(active.timer);
    active.layer.remove();
    activeBadges.delete(row);
  }

  // Only signal a wake-up. The worker checks its daily cache first and
  // never gets a tab address, wallet or trade in the request payload.
  let nextWake = 0;
  function wakeUpdates() {
    if (!running || document.hidden || !onPulse() || Date.now() < nextWake) return;
    nextWake = Date.now() + 3600000;
    api.runtime.sendMessage({ type: "apfx-check-release" }).catch(() => {});
  }
  setInterval(wakeUpdates, 3600000);

  function reconcile() {
    const next = location.pathname + location.search;
    const pulse = onPulse();
    const active = Boolean(settings?.enabled && !document.hidden && pulse);
    const chains = selectedChains();
    const groups = active && settings.groupAlerts;
    if (groups !== watchingGroups) watchGroups(groups);
    // A previous unpacked manifest can still inject pulse.js without cards.js
    // until the user reloads the extension from the update prompt.
    if (typeof PulseCards !== "undefined") PulseCards.configure(settings, pulse, chains);
    if (next === route && running === active) return;
    route = next;
    running = active;
    selected = chains;
    cancelAnimationFrame(frame);
    clearTimeout(retry);
    frame = retry = 0;
    pending.clear();
    seen.clear();
    for (const row of activeBadges.keys()) dropBadge(row);
    observe();
    if (active) { warmEffects(); wakeUpdates(); }
  }

  function warmEffects() {
    for (const side of PulseSettings.sides) {
      if (settings[side].durationMs) void PulseArt.prepare(settings[side].effect).catch(() => {});
    }
  }

  function receive(event, group = false) {
    if (group && !watchingGroups) return;
    if (!running || !onPulse() || typeof event.detail !== "string" || event.detail.length > 2_000_000) return;
    let trades;
    try { trades = JSON.parse(event.detail); } catch { return; }
    if (!Array.isArray(trades)) return;
    const now = Date.now();
    for (const [id, at] of seen) {
      if (now - at < 25_000) break;
      seen.delete(id);
    }
    for (const trade of trades) {
      if (!selected.has(trade?.chain) || !Object.hasOwn(addresses, trade.chain)) continue;
      if (typeof trade.wallet !== "string" || typeof trade.token !== "string" || typeof trade.pair !== "string") continue;
      if (typeof trade.name !== "string" || trade.name.length > 80 || typeof trade.emoji !== "string" || trade.emoji.length > 32) continue;
      if (!addresses[trade.chain].test(trade.token)) continue;
      if (!addresses[trade.chain].test(trade.wallet)) {
        if (!group) continue;
        trade.wallet = ""; // group activity can hide the member's public address
      }
      if (!["buy", "sell"].includes(trade.side) || typeof trade.signature !== "string" || trade.signature.length > 100) continue;
      if (!Number.isFinite(trade.timestamp) || Math.abs(now - trade.timestamp) > 20_000) continue;
      trade.group = group;
      if (group && !trade.name) trade.name = PulseSettings.cardText(settings.language, "group");
      trade.wallet = keyOf(trade.wallet, trade.chain);
      trade.token = keyOf(trade.token, trade.chain);
      // The group and the tracker can report the same fill in either order.
      // Keep separate tracker legs while suppressing cross-source echoes.
      const fill = [trade.chain, trade.signature, trade.token, trade.side].join("|");
      const id = group ? "group|" + fill : [fill, trade.wallet, trade.leg, trade.outer].join("|");
      if (seen.has(id) || seen.has((group ? "tracker|" : "group|") + fill)) continue;
      seen.set(id, now);
      if (!group && !seen.has("tracker|" + fill)) seen.set("tracker|" + fill, now);
      while (seen.size > 8192) seen.delete(seen.keys().next().value);
      if (muted.has(tradeKey(trade))) continue;
      pending.set(id, { trade, received: now });
      if (pending.size > 512) pending.delete(pending.keys().next().value);
    }
    requestPaint();
  }

  function sameChain(row, trade) {
    if (trade.chain === "sol") return true; // Solana mints don't share the EVM address format.
    const marked = row.closest("[data-chain]")?.getAttribute("data-chain");
    if (marked) return marked.toLowerCase() === trade.chain;
    if ([...selected].every(chain => chain === "sol" || chain === trade.chain)) return true;
    // On a mixed-EVM board, the same hexadecimal address can exist on two chains.
    for (const link of row.querySelectorAll('a[href*="chain="]')) {
      let url;
      try { url = new URL(link.href); } catch { continue; }
      if (url.origin !== location.origin) continue;
      const path = /^\/(?:meme|t|token)\/(0x[\da-f]{40})\/?$/i.exec(url.pathname);
      if (path && [trade.token, trade.pair?.toLowerCase()].includes(path[1].toLowerCase())) {
        return url.searchParams.get("chain") === trade.chain;
      }
    }
    return false;
  }

  function isVisible(row) {
    const bounds = row.getBoundingClientRect();
    return bounds.width > 0 && bounds.height > 0 && bounds.bottom > 0 && bounds.top < innerHeight &&
      bounds.right > 0 && bounds.left < innerWidth;
  }

  function show(row, trade, options = settings, demo = false) {
    dropBadge(row);
    const layer = PulseBadge.layer(trade, options, { demo });
    row.append(layer);
    const watch = new MutationObserver(() => {
      const address = row.getAttribute(rowAttr) || "";
      if (keyOf(address, trade.chain) !== trade.token) dropBadge(row);
    });
    watch.observe(row, { attributes: true, attributeFilter: [rowAttr] });
    const timer = setTimeout(() => dropBadge(row), options[trade.side].durationMs);
    activeBadges.set(row, { layer, watch, time: trade.timestamp, timer, key: demo ? null : tradeKey(trade), group: trade.group });
  }

  function testCards(side, options) {
    if (!onPulse() || document.hidden) return { pulse: false, count: 0 };
    const targets = [];
    for (const column of ["newPairs", "finalStretch", "migrated"]) {
      const candidates = [];
      const selector = '[data-perf-id="pulse-' + column + '"] [' + rowAttr + ']';
      for (const row of document.querySelectorAll(selector)) {
        if (activeBadges.get(row)?.time > 0) continue;
        const rect = row.getBoundingClientRect();
        const x = rect.left + rect.width / 2;
        const y = rect.top + rect.height / 2;
        if (rect.width && rect.height && x >= 0 && x < innerWidth && y >= 0 && y < innerHeight) {
          candidates.push({ row, x, y });
        }
      }
      candidates.sort((a, b) => a.y - b.y);
      let count = 0;
      for (const { row, x, y } of candidates) {
        // Virtualized lists mount extra rows above and below their scrollport.
        if (!row.contains(document.elementFromPoint(x, y))) continue;
        targets.push(row);
        if (++count === 3) break;
      }
    }
    const chains = [...selectedChains()].filter(chain => chain !== "sol");
    for (const [row, active] of activeBadges) {
      if (active.time === 0) dropBadge(row);
    }
    const visual = options[side].durationMs > 0;
    for (const row of visual ? targets : []) {
      const trade = PulseBadge.example(side);
      const token = row.getAttribute(rowAttr);
      const evm = addresses.base.test(token);
      trade.chain = row.closest("[data-chain]")?.getAttribute("data-chain") ||
        (evm ? (chains.length === 1 ? chains[0] : "") : addresses.sol.test(token) ? "sol" : "");
      if (!["sol", "base", "eth"].includes(trade.chain)) delete trade.amount;
      trade.token = keyOf(token, trade.chain);
      show(row, trade, options, true);
    }
    if (targets.length && options.sound) api.runtime.sendMessage({ type: "apfx-play", side, demo: true }).catch(() => {});
    return { pulse: true, count: targets.length, visual, sound: options.sound, effect: options[side].effect, version: PulseSettings.version };
  }

  function indexCards() {
    const cards = new Map();
    for (const row of document.querySelectorAll("[" + rowAttr + "]")) {
      const raw = row.getAttribute(rowAttr);
      const address = /^0x/i.test(raw) ? raw.toLowerCase() : raw;
      if (!cards.has(address)) cards.set(address, []);
      cards.get(address).push(row);
    }
    return cards;
  }

  function paint() {
    frame = 0;
    if (!running || !onPulse() || document.hidden) return;
    const now = Date.now();
    let cards;
    let retryCards = false;
    const visible = new Map();
    const winners = new Map();
    let newest;
    for (const [id, entry] of pending) {
      const { trade } = entry;
      if (now - entry.received > 850) { pending.delete(id); continue; }
      cards ??= indexCards();
      let shown = false;
      for (const row of cards.get(trade.token) ?? []) {
        if (!sameChain(row, trade)) continue;
        if (!visible.has(row)) visible.set(row, isVisible(row));
        if (!visible.get(row)) continue;
        shown = true;
        if (trade.timestamp < (activeBadges.get(row)?.time ?? 0)) continue;
        if (!newest || trade.timestamp >= newest.timestamp) newest = trade;
        if (settings[trade.side].durationMs > 0 && trade.timestamp >= (winners.get(row)?.timestamp ?? 0)) {
          winners.set(row, trade);
        }
      }
      if (shown || now - entry.received >= 650) pending.delete(id);
      else retryCards = true;
    }
    // Finish all layout reads before DOM writes, even for a burst on a single mint.
    for (const [row, trade] of winners) show(row, trade);
    if (newest && settings.sound) {
      api.runtime.sendMessage({ type: "apfx-play", side: newest.side, walletKey: tradeKey(newest), group: newest.group }).catch(() => {});
    }
    if (retryCards && !retry) retry = setTimeout(() => { retry = 0; requestPaint(); }, 180);
  }

  document.addEventListener("pulse-signals:trades", receive);
  walletPort.addEventListener("activity-state", event => {
    if (["ready", "filtered", "closed"].includes(event.detail)) groupState = event.detail;
  });
  walletPort.addEventListener("activity-tx", event => receive(event, true));
  document.addEventListener("pulse-signals:ready", bindWallets, { once: true });
  bindWallets();
  document.addEventListener("pulse-signals:ready", observe);
  document.addEventListener("pulse-signals:state", event => {
    if (typeof event.detail !== "string" || event.detail.length > 1000) return;
    try {
      const next = JSON.parse(event.detail);
      if (["worker", "socket", ""].includes(next.source) && Array.isArray(next.chains)) {
        state = { source: next.source, chains: next.chains };
        listRevision++;
      }
    } catch { /* malformed page event */ }
  });
  document.addEventListener("pulse-signals:session", () => {
    if (!running) return;
    pending.clear();
    seen.clear();
    for (const row of activeBadges.keys()) dropBadge(row);
  });
  document.addEventListener("visibilitychange", reconcile);
  window.addEventListener("pageshow", reconcile);
  window.addEventListener("popstate", reconcile);
  if (window.navigation) window.navigation.addEventListener("currententrychange", reconcile);
  else setInterval(reconcile, 1000);

  api.runtime.onMessage.addListener((message, sender, reply) => {
    if (sender.id !== api.runtime.id) return;
    if (message?.type === "apfx-status") {
      const info = { pulse: onPulse(), version: PulseSettings.version, groupState, ...state };
      if (info.pulse && running && !document.hidden && typeof message.walletsSince === "string") {
        info.walletVersion = tabSession + ":" + listRevision;
        if (message.walletsSince !== info.walletVersion) info.wallets = walletSnapshot();
      }
      reply(info);
    }
    if (message?.type === "apfx-test" && ["buy", "sell"].includes(message.side)) {
      if (message.version !== PulseSettings.version) { reply({ stale: true }); return; }
      const options = PulseSettings.read(message.preview);
      const profile = options[message.side];
      const ready = profile.durationMs ? PulseArt.prepare(profile.effect) : Promise.resolve();
      ready.then(() => reply(testCards(message.side, options)), () => reply({ artError: true }));
      return true;
    }
  });
  PulseSettings.watch([...PulseSettings.keys, "mutedWallets"], (saved, changes) => {
    if (!settings || changes.includes("mutedWallets")) {
      muted = PulseSettings.muted(saved);
      for (const [id, entry] of pending) if (muted.has(tradeKey(entry.trade))) pending.delete(id);
      for (const [row, badge] of activeBadges) if (badge.key && muted.has(badge.key)) dropBadge(row);
      if (changes.length === 1 && settings) return;
    }
    const previous = settings;
    settings = PulseSettings.read(saved);
    if (running && previous && PulseSettings.sides.some(side =>
      previous[side].effect !== settings[side].effect || (!previous[side].durationMs && settings[side].durationMs))) warmEffects();
    reconcile();
  });
})();
