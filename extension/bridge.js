// The tracker bridge keeps membership in memory. Document events carry only
// matched trades and aggregate readiness, never the wallet directory.
(() => {
  "use strict";
  const CONTROL = "pulse-signals:observe";
  const FEED = "pulse-signals:trades";
  const STATE = "pulse-signals:state";
  const solAddress = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
  const evmAddress = /^(?:0x)?[0-9a-f]{40}$/i;
  const chains = new Map([[0, "sol"], [8, "sol"], [3, "base"]]);
  const origins = {
    sol: ["https://sol-api1.axiom.trade", "https://sol-api2.axiom.trade"],
    base: ["https://base-api1.axiom.trade", "https://base-api2.axiom.trade"]
  };
  const lists = new Map();
  const ownSignals = new WeakSet();
  const livePulse = () => !document.hidden && /\/pulse\/?$/.test(location.pathname);
  const normalize = (address, chain) => chain === "base" ? "0x" + address.replace(/^0x/i, "").toLowerCase() : address;
  const listRoute = /^https:\/\/(sol|base)-api\d+\.axiom\.trade\/tracked-wallets(?:\?[^#]*)?$/;
  const editRoute = /^https:\/\/(?:(sol|base)-)?api\d*\.axiom\.trade\/(?:add|update|remove|delete|import)-tracked-wallets?(?:-v\d+)?(?:\?[^#]*)?$/;
  const liveSources = { worker: null, socket: null };
  const feedSource = () => liveSources.worker ? "worker" : liveSources.socket ? "socket" : "";

  // A replacement can open before the previous connection finishes closing.
  // Keep just its identity, without holding a port or socket open.
  function watchSource(kind) {
    const id = Symbol(kind);
    return open => {
      if (!open && liveSources[kind] !== id) return;
      if (open && liveSources[kind] === id) return;
      const previous = feedSource();
      liveSources[kind] = open ? id : null;
      if (lists.size && previous !== feedSource()) announce();
    };
  }

  // The two content scripts meet at document_start. Reply synchronously on a
  // detached node, only when Wallet List needs a new snapshot. Never expose the
  // user's local notification preferences to the page or request the list again.
  document.addEventListener("pulse-signals:bind", event => {
    const port = event.relatedTarget;
    if (!(port instanceof HTMLElement) || port.isConnected) return;
    event.preventDefault(); // acknowledge the one-time handoff
    port.addEventListener("read-wallets", () => {
      if (!livePulse() || port.isConnected) return;
      const rows = [];
      for (const [chain, list] of lists) {
        if (!list.wallets) continue;
        for (const [address, { name, emoji }] of list.wallets) rows.push({ chain, address, name, emoji });
      }
      port.dispatchEvent(new CustomEvent("wallet-rows", { detail: JSON.stringify(rows) }));
    });
  }, { once: true });

  function announce() {
    const state = { source: feedSource(), chains: [...lists].map(([chain, list]) => ({
      chain, count: list.wallets?.size ?? null, error: list.error
    })) };
    document.dispatchEvent(new CustomEvent(STATE, { detail: JSON.stringify(state) }));
  }

  function deliver(trades, list) {
    if (!livePulse()) return;
    const batch = [];
    for (const trade of trades) {
      const wallet = list.wallets?.get(normalize(trade.wallet, trade.chain));
      if (wallet && Date.now() - trade.arrived < 4500) batch.push({ ...trade, ...wallet });
    }
    if (batch.length) document.dispatchEvent(new CustomEvent(FEED, { detail: JSON.stringify(batch) }));
  }

  function acceptList(chain, list, data, revision) {
    if (lists.get(chain) !== list || !livePulse() || revision < list.applied || !Array.isArray(data?.trackedWallets)) return false;
    const wallets = new Map();
    const address = chain === "sol" ? solAddress : evmAddress;
    for (const row of data.trackedWallets) {
      if (!Array.isArray(row) || typeof row[0] !== "string" || !address.test(row[0])) continue;
      const name = typeof row[1] === "string" ? row[1].trim().slice(0, 80) : "";
      const emoji = typeof row[2] === "string" && row[2].length <= 32 && !/^https?:/i.test(row[2]) ? row[2] : "";
      wallets.set(normalize(row[0], chain), { name: name || row[0].slice(0, 5) + "…" + row[0].slice(-4), emoji });
    }
    list.wallets = wallets;
    list.applied = revision;
    list.updated = Date.now();
    list.error = "";
    clearTimeout(list.timer);
    deliver(list.buffer.splice(0), list);
    announce();
    return true;
  }

  function discardList(list) {
    clearTimeout(list.timer);
    list.controller?.abort();
    list.wallets?.clear();
    list.buffer.length = 0;
  }

  function scheduleList(chain, delay = 800) {
    const old = lists.get(chain);
    if (old) discardList(old);
    const list = { wallets: null, controller: null, buffer: [], updated: 0, attempt: 0, revision: 0, applied: 0, error: "" };
    lists.set(chain, list);
    list.timer = setTimeout(() => refresh(chain, list), delay);
  }

  // Reuse Axiom's exact list GET. When its manager edits a list, only the
  // successful status is needed to invalidate membership; never inspect a write.
  const siteFetch = window.fetch;
  window.fetch = new Proxy(siteFetch, {
    apply(target, receiver, args) {
      const result = Reflect.apply(target, receiver, args);
      if (!lists.size) return result;
      const [input, init] = args;
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input instanceof Request ? input.url : "";
      const match = listRoute.exec(url);
      if (!match) {
        const edit = editRoute.exec(url);
        if (edit && (init?.method ?? input?.method ?? "GET").toUpperCase() === "POST") {
          const chain = edit[1] || "sol";
          const list = lists.get(chain);
          if (list) result.then(response => {
            if (response.ok && lists.get(chain) === list) { scheduleList(chain, 120); announce(); }
          }).catch(() => {});
        }
        return result;
      }
      const list = lists.get(match[1]);
      if (!list || (init?.method ?? input?.method ?? "GET").toUpperCase() !== "GET" || ownSignals.has(init?.signal)) return result;
      const revision = ++list.revision;
      result.then(async response => {
        if (lists.get(match[1]) !== list || response.redirected || revision < list.applied) return;
        if ([401, 403].includes(response.status)) {
          list.wallets = null;
          list.applied = revision;
          list.buffer.length = 0;
          list.error = response.status === 401 ? "auth" : "denied";
          announce();
          return;
        }
        if (!response.ok) return;
        acceptList(match[1], list, await response.clone().json(), revision);
      }).catch(() => {});
      return result;
    }
  });

  // Axiom can already have its list in memory (SPA navigation or its boot
  // worker). In that case use the same read-only route with the page's fetch.
  async function refresh(chain, list) {
    if (lists.get(chain) !== list || list.controller || !livePulse()) return;
    clearTimeout(list.timer);
    const controller = new AbortController();
    list.controller = controller;
    list.attempt = Date.now();
    const revision = ++list.revision;
    const previousSuccess = list.applied;
    let error = "network";
    try {
      for (const origin of origins[chain]) {
        if (controller.signal.aborted || revision < list.applied) return;
        const request = new AbortController();
        ownSignals.add(request.signal);
        const cancel = () => request.abort();
        controller.signal.addEventListener("abort", cancel, { once: true });
        const timeout = setTimeout(cancel, 3500);
        try {
          const response = await window.fetch(origin + "/tracked-wallets", {
            method: "GET", credentials: "include", cache: "no-store",
            redirect: "error", referrerPolicy: "origin", signal: request.signal
          });
          if (response.status === 401 || response.status === 403) {
            error = response.status === 401 ? "auth" : "denied";
            break;
          }
          if (response.ok && acceptList(chain, list, await response.json(), revision)) return;
        } catch { /* try the other first-party origin */ }
        finally {
          clearTimeout(timeout);
          controller.signal.removeEventListener("abort", cancel);
        }
      }
      if (lists.get(chain) !== list || list.applied !== previousSuccess) return;
      list.wallets = null;
      list.buffer.length = 0;
      list.error = error;
      list.timer = setTimeout(() => refresh(chain, list), 30_000);
      announce();
    } finally { list.controller = null; }
  }

  function configure(selected, reset = false) {
    for (const [chain, list] of lists) {
      if (selected.includes(chain) && !reset) continue;
      discardList(list);
      lists.delete(chain);
    }
    for (const chain of selected) {
      if (!Object.hasOwn(origins, chain) || lists.has(chain)) continue;
      scheduleList(chain);
    }
    announce();
  }

  document.addEventListener(CONTROL, event => {
    configure(livePulse() && typeof event.detail === "string" ? event.detail.split(",").filter(Boolean) : []);
  });

  function acceptFrame(raw) {
    if (!lists.size || !livePulse()) return;
    if (typeof raw !== "string" || raw.length > 4_000_000) return;
    if (raw.startsWith("{")) {
      if (/"type"\s*:\s*"hello"/.test(raw)) {
        document.dispatchEvent(new Event("pulse-signals:session"));
        configure([...lists.keys()], true);
      }
      return;
    }
    if (!/^\s*\[\s*(?:0|3|8)\s*,/.test(raw)) return;
    let envelope;
    try { envelope = JSON.parse(raw); } catch { return; }
    const chain = chains.get(envelope[0]);
    const list = lists.get(chain);
    if (!list || !Array.isArray(envelope[1])) return;

    // Axiom Eucalyptus v1. Kind 1 is a live trade. Snapshots and transfers
    // have other kinds. Both Solana feeds and Base share these wire positions.
    const address = chain === "sol" ? solAddress : evmAddress;
    const batch = [];
    for (const row of envelope[1]) {
      if (!Array.isArray(row) || row.length < 39 || row[0] !== 1) continue;
      const [, time, wallet, signature, detail, pair, token] = row;
      const side = detail === 1 || detail === 2 ? "buy" : detail === 3 || detail === 4 ? "sell" : null;
      if (!side || typeof wallet !== "string" || typeof token !== "string" || !address.test(wallet) || !address.test(token)) continue;
      if (typeof signature !== "string" || signature.length < 32 || signature.length > 100) continue;
      const timestamp = typeof time === "number" ? (time < 1e11 ? time * 1000 : time) : Date.parse(time);
      if (!Number.isFinite(timestamp) || Math.abs(Date.now() - timestamp) > 20_000) continue;
      const leg = Number.isSafeInteger(row[30]) ? row[30] : "";
      const outer = envelope[0] === 0 && Number.isSafeInteger(row[31]) ? row[31] : "";
      batch.push({
        chain, wallet: normalize(wallet, chain), token: normalize(token, chain),
        pair: typeof pair === "string" && address.test(pair) ? normalize(pair, chain) : "", signature, side, leg, outer,
        amount: Number.isFinite(row[11]) ? Math.abs(row[11]) : null, timestamp, arrived: Date.now()
      });
    }
    if (!batch.length) return;
    const age = Date.now() - Math.max(list.updated, list.attempt);
    const missing = batch.some(trade => !list.wallets?.has(normalize(trade.wallet, chain)));
    if (!list.wallets || list.controller || age >= 60_000 || (missing && age >= 5000)) {
      for (const trade of batch) list.buffer.push(trade);
      if (list.buffer.length > 512) list.buffer.splice(0, list.buffer.length - 512);
      if (!list.error || age >= 15_000) void refresh(chain, list);
    } else deliver(batch, list);
  }

  function isSiteWorker(script, file, key) {
    const url = new URL(script, location.href);
    if (url.origin !== location.origin) return false;
    if (url.pathname === file) return true;
    const configured = window.__WORKER_URLS__?.[key];
    return typeof configured === "string" && url.href === new URL(configured, location.href).href;
  }

  // Axiom sometimes shares a GET across tabs via its boot-dial worker. Correlate
  // its numeric claim ID with the exact list URL before touching a reply body.
  function listenToBootList(port) {
    const claims = new Map();
    port.postMessage = new Proxy(port.postMessage, {
      apply(target, receiver, args) {
        const result = Reflect.apply(target, receiver, args);
        const message = args[0];
        if (lists.size && message?.kind === "boot-dial-claim" && Number.isSafeInteger(message.id)) {
          const match = typeof message.url === "string" && listRoute.exec(message.url);
          const list = match && lists.get(match[1]);
          if (list && (message.init?.method ?? "GET") === "GET") {
            claims.set(message.id, { chain: match[1], list, revision: ++list.revision });
            if (claims.size > 32) claims.delete(claims.keys().next().value);
          }
        }
        return result;
      }
    });
    port.addEventListener("message", event => {
      if (!claims.size) return;
      const reply = event.data;
      const claim = claims.get(reply?.id);
      if (!claim) return;
      claims.delete(reply.id);
      if (lists.get(claim.chain) !== claim.list || reply.kind !== "boot-dial-response" || reply.status !== 200) return;
      if (!(reply.body instanceof ArrayBuffer) || reply.body.byteLength > 12_000_000) return;
      try {
        const data = JSON.parse(new TextDecoder().decode(reply.body));
        acceptList(claim.chain, claim.list, data, claim.revision);
      } catch { /* an unrecognized reply cannot establish tracker membership */ }
    });
  }

  function listenToWorker(worker, args) {
    const name = typeof args[1] === "string" ? args[1] : args[1]?.name;
    if (name === "axiom-boot-dial" && isSiteWorker(args[0], "/workers/boot-dial.shared-worker.js", "BOOT_DIAL")) {
      listenToBootList(worker.port);
      return;
    }
    // Axiom scopes the tracker worker to the current frontend deployment.
    // Older builds still use the bare name. Always verify the script as well.
    const tracker = "eucalyptus-unified";
    const build = window.__AXIOM_DPL_ID__;
    const scoped = typeof build === "string" && build.length > 0 && name === tracker + "@" + build;
    if (name !== tracker && !scoped) return;
    if (!isSiteWorker(args[0], "/workers/eucalyptus-unified.shared-worker.v1.js", "EUCALYPTUS_UNIFIED")) return;
    const connected = watchSource("worker");
    worker.port.addEventListener("message", event => {
      const message = event.data;
      if (message?.kind === "status") {
        connected(message.state === "open");
      } else if (message?.kind === "frame") {
        connected(true); // Earlier builds can send a frame before any status.
        if (lists.size) acceptFrame(message.text);
      }
    });
    worker.port.addEventListener("close", () => connected(false));
    worker.addEventListener("error", () => connected(false));
  }

  function listenToSocket(socket) {
    const url = new URL(socket.url);
    if (url.origin !== "wss://eucalyptus-unified.axiom.trade" || url.pathname !== "/ws") return;
    const connected = watchSource("socket");
    socket.addEventListener("open", () => connected(true));
    socket.addEventListener("close", () => connected(false));
    socket.addEventListener("error", () => connected(false));
    socket.addEventListener("message", event => {
      if (lists.size) acceptFrame(event.data);
    });
  }

  function observeConstructor(name, attach) {
    const original = window[name];
    if (typeof original !== "function") return;
    window[name] = new Proxy(original, {
      construct(target, args, newTarget) {
        const instance = Reflect.construct(target, args, newTarget);
        // A change in the site's tracker must never break the site's connection.
        try { attach(instance, args); } catch { /* unsupported transport */ }
        return instance;
      }
    });
  }

  observeConstructor("SharedWorker", listenToWorker);
  observeConstructor("WebSocket", listenToSocket);
  document.dispatchEvent(new Event("pulse-signals:ready"));
})();
