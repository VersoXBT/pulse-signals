"use strict";

const PulseCards = (() => {
  const api = globalThis.browser ?? chrome;
  const rowAttr = "data-pulse-token-address";
  const rowSelector = "[" + rowAttr + "]";
  const columns = ["newPairs", "finalStretch", "migrated"];
  const columnSelector = columns.map(name => '[data-perf-id="pulse-' + name + '"]').join(",");
  const tickerSelector = '[data-token-ticker], [data-field="ticker"], .truncate.text-textPrimary';
  const nameSelector = '[data-token-name], [data-field="name"], .ri-file-copy-line';
  const postSelector = 'a[href*="/status" i]';
  // X post IDs exceed Number.MAX_SAFE_INTEGER. Never match handles, profiles,
  // communities, tracking parameters or URLs pointing at a different host.
  const postPattern = /^(?:(?:https?:)?\/\/)?(?:(?:www|mobile|m)\.)?(?:x|twitter)\.com\/(?:(?:i\/web|[a-z0-9_]{1,30})\/)?status(?:es)?\/([1-9]\d{0,19})(?=$|[/?#])/i;
  const nativeSol = "So11111111111111111111111111111111111111112";
  const quotes = new Map([
    [nativeSol, "SOL"], ["11111111111111111111111111111111", "SOL"],
    ["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "USDC"],
    ["Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", "USDT"],
    ["USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB", "USD1"],
    ["2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH", "USDG"],
    ["3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh", "WBTC"],
    ["5XZw2LKTyrfvfiskJ78AMpackRjPcyCif1WhUsPDuVqQ", "WBTC"],
    ["58QyXQ1UDgHh64EiTsCeevVM9cLPqBDNf3qZE6EdfUhZ", "FRONTIER"],
    ["PreweJYECqtQwBtpxHL171nL2K6umo692gTm7Q3rpgF", "OPENAI"],
    ["cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij", "CBBTC"],
    ["pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn", "PUMP"],
    ["DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", "BONK"],
    ["0x4200000000000000000000000000000000000006", "ETH"],
    ["0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", "USDC"],
    ["0x0555e30da8f98308edb960aa94c0db47230d2b9c", "WBTC"],
    ["0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf", "CBBTC"]
  ]);
  const quoteSelector = '[data-quote-ticker], [data-quote-chip], [data-field="quote"], [data-settings-target~="quoteChip"]';
  const countSelector = ".ri-image-circle-line";
  const board = new Map();
  const cards = new Map();
  const dirty = new Set();
  const positions = new Set();
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let settings;
  let networks;
  let active = false;
  let background = false;
  let discoverTimer;
  let flushTimer;
  let resizeFrame;
  let visibleSince = 0;
  let generation = 0;
  let revision = 0;

  function readDisplay(node) {
    let result;
    function receive(event) {
      if (typeof event.detail !== "string" || event.detail.length > 2000) return;
      try { result = JSON.parse(event.detail); } catch { /* use the visible fields */ }
    }
    node.addEventListener("pulse-signals:card-info", receive, { once: true });
    node.dispatchEvent(new Event("pulse-signals:card-read"));
    node.removeEventListener("pulse-signals:card-info", receive);
    return result;
  }

  function text(value, limit) {
    return typeof value === "string" ? value.trim().slice(0, limit) : "";
  }

  function tokenImage(row) {
    // The row may also have smaller social, wallet and chain images.
    return row.querySelector('[class~="group/image"][class~="shrink-0"], [data-token-image]') ??
      row.querySelector('img[width="57"], img[width="68"]') ?? row.querySelector("img.object-cover");
  }

  function time(value) {
    if (!value) return 0;
    let ms = Number(value);
    if (!Number.isFinite(ms)) ms = Date.parse(value);
    else if (ms < 1e11) ms *= 1000;
    const now = Date.now();
    return ms > 1e12 && ms < now + 30_000 ? Math.min(ms, now) : 0;
  }

  function ageDate(row) {
    const node = row.querySelector("time[datetime], [data-token-age], .text-primaryGreen.font-medium");
    const absolute = time(node?.getAttribute("datetime"));
    if (absolute) return absolute;
    const match = /^(\d+)\s*([smhdсчмд])$/i.exec(node?.textContent.trim() || "");
    if (!match) return 0;
    const unit = { s: 1, m: 60, h: 3600, d: 86400, с: 1, м: 60, ч: 3600, д: 86400 };
    return Math.floor(Date.now() / 1000) * 1000 - Number(match[1]) * unit[match[2].toLowerCase()] * 1000;
  }

  function quoteOf(row, data, chain, mint) {
    if (quotes.has(mint)) return { quote: quotes.get(mint), rank: 4 };
    const symbol = value => {
      const ticker = text(value, 32).toUpperCase();
      if (ticker === "WSOL" && chain === "sol") return "SOL";
      if (ticker === "WETH" && chain === "base") return "ETH";
      if (ticker === "NATIVE") return chain === "sol" ? "SOL" : "ETH";
      return /^[A-Z0-9._$-]{1,12}$/.test(ticker) &&
        !["OTHER","UNKNOWN","CUSTOM","STOCK","TOKEN","QUOTE","ICON","LOGO","IMAGE"].includes(ticker) ? ticker : "";
    };
    const exact = symbol(data.quote) || symbol(row.dataset.quoteTicker);
    if (exact) return { quote: exact, rank: 3 };
    const chip = row.querySelector(quoteSelector);
    const visual = symbol(chip?.dataset.quoteTicker) || symbol(chip?.textContent) ||
      symbol(chip?.getAttribute("title")) || symbol(chip?.getAttribute("alt")) ||
      symbol(chip?.querySelector("img[alt]")?.alt);
    if (visual) return { quote: visual, rank: 2 };
    const code = symbol(data.currency);
    if (code && (!mint || !["SOL", "ETH"].includes(code))) return { quote: code, rank: 1 };
    return { quote: "", rank: 0 };
  }

  function isQuoteIcon(card, image) {
    if (image.closest('[class~="group/image"],[data-token-image]')) return false;
    if (card.quoteLogo && (image.currentSrc === card.quoteLogo || image.getAttribute("src") === card.quoteLogo)) return true;
    if (card.quoteMint && image.currentSrc.includes("/" + card.quoteMint + ".")) return true;
    const alt = image.alt.trim().toUpperCase();
    const chip = image.closest(quoteSelector);
    if (chip && chip !== card.row) {
      // When Axiom corrects a quote, its previous chip may survive one render.
      if (!alt || !card.quote || !/^[A-Z0-9._$-]{1,12}$/.test(alt)) return true;
      return alt === card.quote || alt === "W" + card.quote && ["ETH", "SOL"].includes(card.quote);
    }
    return !!card.quote && alt === card.quote && Number(image.getAttribute("width")) <= 24;
  }

  function quoteImage(card) {
    // Prefer the actual quote chip. Axiom can also render it without the
    // settings wrapper, as a 16px image among the social icons.
    const chip = card.row.querySelector(quoteSelector);
    const icon = chip?.matches("img") ? chip : chip?.querySelector("img");
    if (icon && isQuoteIcon(card, icon)) return icon;
    for (const img of card.row.querySelectorAll("img")) if (isQuoteIcon(card, img)) return img;
    return null;
  }

  function postOf(row, twitter) {
    const metadata = typeof twitter === "string" && postPattern.exec(twitter);
    if (metadata) return metadata[1];
    let post = "";
    for (const link of row.querySelectorAll(postSelector)) {
      const id = postPattern.exec(link.getAttribute("href").trim())?.[1];
      if (!id) continue;
      if (link.querySelector(".ri-quill-pen-line")) return id;
      if (post === "") post = id;
      else if (post !== id) post = null;
    }
    return post;
  }

  function nameElement(row) {
    const node = row.querySelector(nameSelector);
    return node?.matches("i") ? node.previousElementSibling || node.parentElement : node;
  }

  function describe(card) {
    const { row, column } = card;
    const raw = row.getAttribute(rowAttr) || "";
    const data = readDisplay(row) || {};
    const marked = data.chain || row.closest("[data-chain]")?.dataset.chain;
    const sol = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(raw);
    const chain = sol ? "sol" : "base";
    if (!networks.has(chain) || (!sol && !/^0x[\da-f]{40}$/i.test(raw))) return null;
    if (marked && marked !== chain && !(sol && marked === "sol-v2")) return null;
    if (!marked && !sol && [...networks].some(key => key !== "sol" && key !== "base")) return null;
    const address = sol ? raw : raw.toLowerCase();
    const tickerNode = row.querySelector(tickerSelector);
    const nameNode = nameElement(row);
    const post = postOf(row, data.twitter);
    const clearPost = !post && Boolean(card.post || data.twitter);
    card.post = post;
    const title = tickerNode?.getAttribute("title");
    const image = tokenImage(row);
    const img = image?.matches("img") ? image : image?.querySelector("img[alt]");
    const name = text(data.name || row.dataset.tokenName || nameNode?.dataset.tokenName ||
      nameNode?.textContent || img?.getAttribute("alt"), 200);
    const ticker = text(data.ticker || row.dataset.tokenTicker || tickerNode?.dataset.tokenTicker ||
      (title !== tickerNode?.dataset.apfxChanged && title) || tickerNode?.textContent, 100);
    const migrated = column === "migrated";
    // In Migrated the displayed age can be the new pool's age. Prefer token
    // creation, then the original pair, then pre-migration observations.
    const tokenTime = time(data.created) || time(row.dataset.tokenCreatedAt);
    const originalPair = time(data.originalPair);
    const exactAge = time(data.ageDate) || time(data.pairTime);
    const age = exactAge || ageDate(row);
    const created = tokenTime || originalPair || age;
    const timeRank = tokenTime ? 6 : originalPair ? 5 : !age ? 0 : (migrated ? 0 : 2) + (exactAge ? 2 : 1);
    const migratedAt = migrated ? time(row.dataset.migratedAt) : 0;
    const rawMint = text(data.mint || row.dataset.quoteTokenAddress, 64);
    const mint = sol ? (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(rawMint) ? rawMint : "") :
      (/^0x[\da-f]{40}$/i.test(rawMint) ? rawMint.toLowerCase() : "");
    const { quote, rank } = quoteOf(row, data, chain, mint);
    card.chain = chain;
    card.quote = quote;
    card.quoteLogo = data.logo;
    card.quoteMint = mint;
    const logo = quote && quoteImage(card);
    card.iconChanged = PulseQuotes.remember(chain, mint, quote, logo);
    return { address, chain, name, ticker, post, clearPost, created, timeRank, migratedAt, pairTime: migrated ? age : 0,
      column, quote, rank, mint };
  }

  function metricNode(row) {
    const known = row.querySelector('[data-metric="marketCap"], [data-market-cap-usd]');
    if (known) return known;
    const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    for (let node; (node = walker.nextNode());) {
      if (!/^\s*(?:MC|Market Cap)\s*(?:\$|$)/i.test(node.data)) continue;
      const label = node.parentElement;
      for (let target = label, i = 0; target && target !== row && i < 4; target = target.parentElement, i++) {
        if (/\b(?:MC|Market Cap)\s*\$/i.test(target.textContent)) return target;
      }
    }
    return null;
  }

  function overLimit(card) {
    const row = card.row;
    const raw = row.dataset.marketCapUsd;
    if (raw) return Number(raw) > 21000;
    if (!card.metric || !row.contains(card.metric)) card.metric = metricNode(row);
    const node = card.metric;
    if (!node) return false;
    if (node.dataset.marketCapUsd) return Number(node.dataset.marketCapUsd) > 21000;
    const source = node.textContent.replace(/[\s\u00a0]/g, "");
    const match = /(?:MarketCap|MC)\$([\d.,]+)([KMB]?)/i.exec(source) ||
      (node.dataset.metric === "marketCap" && /\$([\d.,]+)([KMB]?)/i.exec(source));
    if (!match) return false;
    const unit = match[2].toUpperCase();
    const amount = match[1].replace(/,(?=\d{3}(?:[.,]|$))/g, "").replace(",", ".");
    const dollars = Number(amount) * ({ K: 1e3, M: 1e6, B: 1e9 }[unit] || 1);
    card.rounded = dollars === 21000;
    if (card.rounded) {
      const exact = readDisplay(node);
      if (Number.isFinite(exact)) return exact > 21000;
    }
    return dollars > 21000;
  }

  function positionMarks() {
    resizeFrame = 0;
    const offsets = [];
    for (const card of positions) {
      if (!card.mark?.isConnected || !card.image?.isConnected) continue;
      const image = card.image.getBoundingClientRect();
      const box = card.row.getBoundingClientRect();
      if (!image.width || !box.width) continue;
      const x = Math.round(image.left - box.left), y = Math.round(image.top - box.top);
      if (!card.pair) {
        offsets.push([card.mark, Math.max(1, x - 6), Math.max(1, y - 6), 0]);
        continue;
      }
      // The top margin is separate from the thumbnail. Fit the entire strip
      // between the row's left edge and Axiom's variable-width reuse counter.
      const count = card.counter?.getBoundingClientRect();
      const edge = count?.width && count.top < image.top + 6 && count.left > box.left
        ? Math.min(image.right, count.left - 1) : image.right;
      const room = Math.max(0, Math.round(edge - box.left));
      const coin = Math.max(7, Math.min(16, Math.max(10, y - 3), Math.floor(room / 4)));
      const arrow = Math.min(8, Math.max(4, coin - 4));
      const width = (coin + 2) + 1 + coin * 2 + arrow;
      offsets.push([card.mark, Math.max(1, Math.min(x - 5, room - width)), Math.max(1, y - coin - 3), coin, arrow]);
    }
    positions.clear();
    for (const [mark, left, top, coin, arrow] of offsets) {
      mark.style.left = left + "px";
      mark.style.top = top + "px";
      if (coin) {
        mark.style.setProperty("--apfx-coin", coin + "px");
        mark.style.setProperty("--apfx-arrow", arrow + "px");
      } else {
        mark.style.removeProperty("--apfx-coin");
        mark.style.removeProperty("--apfx-arrow");
      }
    }
  }

  function reposition(card) {
    const counter = card.pair ? card.row.querySelector(countSelector)?.parentElement : null;
    if (counter !== card.counter) {
      if (card.counter) resize.unobserve(card.counter);
      if (counter) resize.observe(counter);
      card.counter = counter;
    }
    positions.add(card);
    if (!resizeFrame) resizeFrame = requestAnimationFrame(positionMarks);
  }

  const resize = new ResizeObserver(entries => {
    for (const entry of entries) {
      const card = cards.get(entry.target.closest(rowSelector));
      if (card?.mark) reposition(card);
    }
  });

  function highlight(card, field, before) {
    const previous = card[field];
    if (!before && !previous) return;
    const node = before && (field === "changedTicker" ? card.row.querySelector(tickerSelector) : nameElement(card.row));
    const hint = before && PulseSettings.cardText(settings.language, "originalText") + " · " + before;
    if (previous && previous === node && previous.dataset.apfxChanged === hint) return;
    if (previous) {
      if (previous.title === previous.dataset.apfxChanged) previous.removeAttribute("title");
      delete previous.dataset.apfxChanged;
    }
    card[field] = node || null;
    if (node) {
      node.dataset.apfxChanged = hint;
      if (!node.hasAttribute("title")) node.title = hint;
    }
  }

  function dropMark(card) {
    highlight(card, "changedTicker");
    highlight(card, "changedName");
    if (card.image) resize.unobserve(card.image);
    if (card.counter) resize.unobserve(card.counter);
    resize.unobserve(card.row);
    card.mark?.remove();
    card.image = card.mark = card.counter = card.pair = null;
    positions.delete(card);
  }

  function flipToStar(mark) {
    // Keep the star and the quote strip in place. Only the outgoing N is temporary.
    const front = document.createElement("i");
    front.setAttribute("data-apfx-front", "");
    mark.firstElementChild.after(front);
    mark.setAttribute("data-apfx-flip", "");
    function finish(event) {
      if (event.animationName !== "apfx-coin-turn") return;
      mark.removeEventListener("animationend", finish);
      mark.removeEventListener("animationcancel", finish);
      mark.removeAttribute("data-apfx-flip");
      front.remove();
    }
    mark.addEventListener("animationend", finish);
    mark.addEventListener("animationcancel", finish);
  }

  function renderMark(card) {
    const kind = settings.markLaunches && card.info?.kind;
    if (!kind) { if (card.mark) dropMark(card); return; }
    if (!card.mark || !card.row.contains(card.mark)) {
      const mark = document.createElement("span");
      mark.setAttribute("role", "img");
      const icon = document.createElement("i");
      const strip = document.createElement("span");
      strip.setAttribute("aria-hidden", "true");
      mark.append(icon, strip);
      card.mark = mark;
      card.row.append(mark);
      resize.observe(card.row);
      if (card.image) reposition(card);
    }
    const image = tokenImage(card.row);
    if (image !== card.image) {
      if (card.image) resize.unobserve(card.image);
      card.image = image;
      if (image) { resize.observe(image); reposition(card); }
      else { card.mark.style.left = ""; card.mark.style.top = ""; }
    }
    const pair = settings.showQuote && card.info.pair || null;
    highlight(card, "changedTicker", settings.showTextChanges && card.info.tickerFrom);
    highlight(card, "changedName", settings.showTextChanges && card.info.nameFrom);
    const previous = card.mark.dataset.apfxMark;
    if (previous !== kind) {
      card.mark.dataset.apfxMark = kind;
      if (previous === "new" && kind === "original" && !document.hidden &&
          (settings.fullMotion || !reducedMotion.matches)) flipToStar(card.mark);
    }
    const changed = Boolean(pair) !== Boolean(card.pair);
    card.pair = pair;
    card.mark.toggleAttribute("data-apfx-pair", Boolean(pair));
    PulseQuotes.render(card.mark.lastElementChild, card.chain, pair);
    if (changed) reposition(card);
    const label = kind === "vamp" ? "repeat" : kind;
    const delta = pair ? " " + pair[0].symbol + "→" + pair[1].symbol : "";
    card.mark.setAttribute("aria-label", PulseSettings.cardText(settings.language, label) + delta);
  }

  function renderGlow(card) {
    const left = (card.info?.migratedAt || 0) + 10_000 - Date.now();
    let kind = "";
    if (settings.migrationGlow) {
      if (card.column === "finalStretch" && card.hot && !card.info?.graduated) kind = "final";
      if (card.column === "migrated" && left > 0) kind = "migrated";
    }
    if (!kind) {
      clearTimeout(card.expiry);
      card.glow?.remove();
      card.glow = null;
      return;
    }
    if (!card.glow?.isConnected) {
      card.glow = document.createElement("span");
      card.glow.setAttribute("aria-hidden", "true");
      card.row.append(card.glow);
    }
    if (card.glow.dataset.apfxGlow !== kind) card.glow.dataset.apfxGlow = kind;
    card.glow.toggleAttribute("data-full-motion", settings.fullMotion);
    if (kind === "migrated") {
      clearTimeout(card.expiry);
      card.expiry = setTimeout(() => renderGlow(card), left + 1);
    }
  }

  function remove(card) {
    cards.delete(card.row);
    dirty.delete(card);
    clearTimeout(card.expiry);
    card.glow?.remove();
    dropMark(card);
  }

  function syncColumn(column) {
    column.changed = false;
    const mounted = [...column.node.querySelectorAll(rowSelector)];
    for (const card of column.items) {
      if (column.node.contains(card.row) && card.address === card.row.getAttribute(rowAttr)) continue;
      column.items.delete(card);
      if (cards.get(card.row) === card) remove(card);
    }
    // Pulse orders launches newest first. Process older rows first when an
    // entire snapshot shares one coarse timestamp.
    for (const row of mounted.reverse()) {
      const previous = cards.get(row);
      if (previous?.owner === column) continue;
      if (previous) { previous.owner.items.delete(previous); remove(previous); }
      const card = { row, column: column.name, owner: column, address: row.getAttribute(rowAttr),
        snapshot: !column.seeded, read: true, version: 0 };
      cards.set(row, card);
      column.items.add(card);
      dirty.add(card);
    }
    if (mounted.length) column.seeded = true;
  }

  function flush() {
    flushTimer = 0;
    if (!active) return;
    for (const column of board.values()) if (column.changed) syncColumn(column);
    const rows = [];
    let iconsChanged = false;
    for (const card of dirty) {
      if (card.read) {
        card.read = false;
        const row = describe(card);
        if (!row) continue;
        if (card.iconChanged) iconsChanged = true;
        card.id = row.chain + ":" + row.address;
        card.incomplete = !row.name || !row.ticker;
        // Axiom may supply the quote or launch date a few renders later.
        // Retry on a bounded backoff instead of inspecting every price mutation.
        card.metaChecks = (card.metaChecks || 0) + 1;
        const waiting = row.rank < 3 || row.timeRank < 3 || (!row.post && card.metaChecks < 3);
        card.retryMeta = waiting && card.metaChecks < 6
          ? Date.now() + 700 * 2 ** (card.metaChecks - 1) : Infinity;
        const key = JSON.stringify([card.id, row.post, row.name, row.ticker, row.quote, row.mint, row.rank, row.column, row.timeRank]);
        if (card.key !== key || Date.now() - card.sent >= 60_000) {
          rows.push({ ...row, snapshot: card.snapshot });
          card.sent = Date.now();
          card.key = key;
          card.snapshot = false;
        }
        if (card.info) renderMark(card);
      }
      if (background) continue;
      if (card.column === "finalStretch") card.hot = overLimit(card);
      renderGlow(card);
    }
    dirty.clear();
    // A repeat may already be visible when the original's image finishes.
    // Repaint just the affected canvases without writing to session storage.
    if (iconsChanged && !background) {
      for (const card of cards.values()) {
        if (card.pair && card.mark) PulseQuotes.render(card.mark.lastElementChild, card.chain, card.pair);
      }
    }
    if (!rows.length) return;
    const session = generation;
    const batch = ++revision;
    api.runtime.sendMessage({ type: "apfx-cards", rows, visibleSince }).then(updates => {
      if (generation !== session || background || !Array.isArray(updates)) return;
      const byId = new Map(updates.map(item => [item.id, item]));
      for (const card of cards.values()) {
        const info = byId.get(card.id);
        if (!info || batch < card.version || card.row.getAttribute(rowAttr) !== card.address) continue;
        card.version = batch;
        card.info = info;
        renderMark(card);
        renderGlow(card);
      }
    }).catch(() => { /* An unpacked extension may have been reloaded. */ });
  }

  function schedule() {
    if (!flushTimer) flushTimer = setTimeout(flush, background ? 500 : 35);
  }

  function onIconLoad(event) {
    const image = event.target;
    if (!(image instanceof HTMLImageElement)) return;
    const card = cards.get(image.closest(rowSelector));
    if (!card || !isQuoteIcon(card, image)) return;
    card.read = true;
    dirty.add(card);
    schedule();
  }

  function onChanges(column, changes) {
    for (const change of changes) {
      const target = change.target.nodeType === Node.ELEMENT_NODE ? change.target : change.target.parentElement;
      if (!target) continue;
      const row = target.closest(rowSelector);
      const card = cards.get(row);
      if (change.attributeName === rowAttr) {
        const previous = cards.get(target);
        if (previous && previous.address !== target.getAttribute(rowAttr)) {
          previous.owner.items.delete(previous);
          remove(previous);
        }
        column.changed = true;
        continue;
      }
      if (!card) {
        if (change.type !== "characterData") column.changed = true;
        continue;
      }
      if (target.closest("[data-apfx-mark],[data-apfx-glow],[data-apfx-overlay]")) continue;
      if (change.attributeName === "href" && !target.matches(postSelector) && !card.post) continue;
      const metadataChange = change.type === "attributes" && change.attributeName !== "data-market-cap-usd";
      const replaced = card.mark && (!row.contains(card.mark) || card.image && !row.contains(card.image) ||
        card.changedTicker && !row.contains(card.changedTicker) || card.changedName && !row.contains(card.changedName));
      const imageMounted = card.mark && !card.image && change.type === "childList" && tokenImage(row);
      let chipChange = false;
      if (change.type === "childList") {
        const chip = target.closest(quoteSelector);
        chipChange = chip && chip !== row;
        if (card.post && !card.read) {
          for (const n of change.removedNodes) {
            if (n.nodeType === Node.ELEMENT_NODE && (n.matches(postSelector) || n.querySelector(postSelector))) {
              card.read = true;
              break;
            }
          }
        }
        let move = card.counter && !row.contains(card.counter);
        for (const n of change.addedNodes) {
          if (n.nodeType !== Node.ELEMENT_NODE) continue;
          if (n.matches(postSelector) || n.querySelector(postSelector)) card.read = true;
          if (!chipChange && (n.matches(quoteSelector) || n.querySelector(quoteSelector))) chipChange = true;
          if (card.pair && !card.counter && (n.matches(countSelector) || n.querySelector(countSelector))) move = true;
        }
        if (move) reposition(card);
      }
      if (metadataChange || replaced || imageMounted || card.incomplete || chipChange) card.read = true;
      if (card.read || !background && card.column === "finalStretch" &&
          (!card.metric || !row.contains(card.metric) || card.metric.contains(target) || change.type === "attributes")) {
        dirty.add(card);
      }
    }
    if (dirty.size || column.changed) schedule();
  }

  function discover() {
    const found = new Set(document.querySelectorAll(columnSelector));
    for (const [node, column] of board) {
      if (found.has(node) && column.name === node.dataset.perfId.slice(6)) continue;
      column.observer.disconnect();
      node.removeEventListener("load", onIconLoad, true);
      for (const card of column.items) if (cards.get(card.row) === card) remove(card);
      board.delete(node);
    }
    for (const node of found) {
      if (board.has(node)) continue;
      const name = node.dataset.perfId.slice(6);
      if (background && name === "migrated") continue;
      const column = { node, name, items: new Set(), changed: true };
      column.observer = new MutationObserver(changes => onChanges(column, changes));
      node.addEventListener("load", onIconLoad, true);
      column.observer.observe(node, {
        subtree: true, childList: true, characterData: !background && name === "finalStretch",
        attributeFilter: [rowAttr, "data-chain", "data-market-cap-usd", "data-token-ticker",
          "data-token-name", "data-token-created-at", "data-quote-ticker", "data-quote-token-address", "data-migrated-at", "href"]
      });
      board.set(node, column);
      schedule();
    }
    for (const card of cards.values()) {
      if (Date.now() - card.sent >= 60_000 || card.incomplete || Date.now() >= card.retryMeta) {
        card.read = true;
      }
      if (card.read || card.rounded) dirty.add(card);
    }
    if (dirty.size) schedule();
    discoverTimer = setTimeout(discover, background ? 3000 : found.size ? 1400 : 240);
  }

  function stop() {
    active = false;
    generation++;
    clearTimeout(discoverTimer);
    clearTimeout(flushTimer);
    cancelAnimationFrame(resizeFrame);
    resizeFrame = flushTimer = 0;
    for (const column of board.values()) {
      column.observer.disconnect();
      column.node.removeEventListener("load", onIconLoad, true);
    }
    board.clear();
    for (const card of cards.values()) remove(card);
    resize.disconnect();
  }

  function configure(options, pulse, selected) {
    settings = options;
    const visibleSignals = options?.migrationGlow || options?.migrationSound && options?.sound;
    if (!pulse || !options?.enabled || !(options.markLaunches || !document.hidden && visibleSignals)) {
      if (active) stop();
      return;
    }
    if (active && (background !== document.hidden || [...networks].join() !== [...selected].join())) stop();
    networks = selected;
    if (!active) {
      active = true;
      background = document.hidden;
      visibleSince = background ? 0 : Date.now();
      discover();
    } else if (!background) {
      for (const card of cards.values()) { renderMark(card); renderGlow(card); }
    }
  }

  return { configure };
})();
