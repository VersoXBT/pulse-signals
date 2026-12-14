// MAIN world. Watch the Activity rows Axiom actually mounts in its group panel.
// This adapter has no network access, chat input, message history or account store.
(() => {
  "use strict";
  const lists = new Map();
  let active = false;
  let timer = 0;
  let state = "";
  let port;
  let propsKey;

  function displayProps(node) {
    if (!node) return;
    if (!propsKey || !Object.hasOwn(node, propsKey)) {
      propsKey = Object.keys(node).find(key => key.startsWith("__reactProps$"));
    }
    return propsKey && node[propsKey];
  }

  function stamp(value) {
    if (typeof value === "number") return value < 1e11 ? value * 1000 : value;
    if (typeof value === "string" && value.length < 48) {
      return /^\d+$/.test(value) ? stamp(Number(value)) : Date.parse(value);
    }
    return NaN;
  }

  // Group activity uses its own display tuple. It has different positions from
  // the existing Wallet Tracker stream. Never infer a mint from the ticker.
  function readTrade(row) {
    if (!row.getElementsByClassName("ri-pulse-line").length) return;
    let message = displayProps(row)?.children?.props?.message;
    if (!message) {
      const children = displayProps(row.firstElementChild)?.children;
      if (Array.isArray(children)) message = children.find(child => child?.props?.message?.t === "tx")?.props.message;
    }
    if (message?.t !== "tx" || !Array.isArray(message.transaction)) return;
    const tx = message.transaction;
    const side = typeof tx[13] === "string" && tx[13].toLowerCase();
    if (side !== "buy" && side !== "sell") return;
    let chain = message.chain;
    if (chain == null && tx.length !== 35 && !(tx.length > 28 && tx[0] === 1)) chain = "sol";
    if (chain === "sol-v2") chain = "sol";
    if (chain !== "sol" && chain !== "base") return;
    const offset = chain === "base" ? 1 : 0;
    const timestamp = stamp(message.ts) || stamp(tx[offset]);
    const address = value => {
      if (typeof value !== "string" || value.length > 44) return "";
      return chain === "base" ? "0x" + value.replace(/^0x/i, "").toLowerCase() : value;
    };
    const token = address(tx[5 + offset]);
    if (!token) return;
    const handle = row.querySelector("span.cursor-pointer.font-medium.text-textPrimary");
    const name = handle?.textContent?.trim().slice(0, 80) || "";
    const amount = typeof tx[10] === "number" || typeof tx[10] === "string" && tx[10].trim()
      ? Math.abs(Number(tx[10])) : NaN;
    const signature = tx[2 + offset];
    // Some aggregated activity rows have no public signature. Their display
    // identity is only useful for de-duplicating remounts in this tab.
    const identity = typeof signature === "string" && signature.length >= 32 && signature.length <= 100
      ? signature : ("activity:" + timestamp + ":" + amount + ":" + name).slice(0, 100);
    return {
      chain, timestamp, signature: identity, token, side, wallet: address(tx[1 + offset]), pair: address(tx[4 + offset]),
      name, emoji: "👥",
      amount: Number.isFinite(amount) ? amount : undefined
    };
  }

  const enabled = button => !button.classList.contains("opacity-65") && button.getAttribute("aria-pressed") !== "false";
  const onPulse = () => !document.hidden && /\/pulse\/?$/i.test(location.pathname);

  function watch(list, button) {
    const start = Date.now();
    const previous = new WeakMap();
    let frame = 0;
    function scan(snapshot = false) {
      frame = 0;
      if (!active || !list.isConnected || !onPulse() || !enabled(button)) return;
      const batch = [];
      for (const row of list.querySelectorAll("[data-index]")) {
        const trade = readTrade(row);
        if (!trade) continue;
        const key = trade.signature + "|" + trade.token + "|" + trade.side;
        if (previous.get(row) === key) continue;
        previous.set(row, key);
        if (snapshot || !Number.isFinite(trade.timestamp) || trade.timestamp < start ||
            Math.abs(Date.now() - trade.timestamp) > 12_000) continue;
        batch.push(trade);
      }
      if (batch.length) port.dispatchEvent(new CustomEvent("activity-tx", { detail: JSON.stringify(batch) }));
    }
    scan(true);
    // Observe just this virtual list, never the rapidly changing Pulse columns.
    // Text-only updates to chat messages and the age labels are irrelevant.
    const observer = new MutationObserver(changes => {
      if (frame) return;
      for (const change of changes) {
        if (change.type === "attributes" || [...change.addedNodes].some(node => node.nodeType === 1)) {
          frame = requestAnimationFrame(() => scan());
          return;
        }
      }
    });
    observer.observe(list, { childList: true, subtree: true, attributeFilter: ["data-index"] });
    return { button, stop() { observer.disconnect(); cancelAnimationFrame(frame); } };
  }

  function report(next) {
    if (next === state) return;
    state = next;
    port.dispatchEvent(new CustomEvent("activity-state", { detail: state }));
  }

  function discover() {
    clearTimeout(timer);
    const found = new Map();
    let filtered = false;
    if (active && onPulse()) {
      // The three filter buttons share a toolbar in both the dock and the
      // floating group window. Identify it without depending on UI language.
      for (const icon of document.getElementsByClassName("ri-chat-4-line")) {
        const toolbar = icon.closest("button")?.parentElement;
        if (!toolbar?.querySelector("button .ri-megaphone-line")) continue;
        const button = toolbar.querySelector("button .ri-pulse-line")?.closest("button");
        const area = toolbar.parentElement?.parentElement;
        const list = area?.querySelector(".scrollbar-thin.flex-col.overflow-y-auto");
        if (!button || !list?.getClientRects().length) continue;
        if (!enabled(button)) { filtered = true; continue; }
        found.set(list, button);
      }
    }
    for (const [list, observer] of lists) {
      if (found.get(list) === observer.button) continue;
      observer.stop();
      lists.delete(list);
    }
    for (const [list, button] of found) if (!lists.has(list)) lists.set(list, watch(list, button));
    report(lists.size ? "ready" : filtered ? "filtered" : "closed");
    if (active) timer = setTimeout(discover, 1200);
  }

  document.addEventListener("pulse-signals:bind", event => {
    port = event.relatedTarget;
    if (!(port instanceof HTMLElement) || port.isConnected) return;
    port.addEventListener("watch-activity", control => {
      active = control.detail === "on";
      discover();
    });
  }, { once: true });
})();
