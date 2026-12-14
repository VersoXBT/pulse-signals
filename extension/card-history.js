"use strict";

// One writer for all Pulse tabs. A tab can be discarded or the MV3 worker
// suspended without changing which mint was first or replaying a migration.
const PulseHistory = (() => {
  const lookback = 5 * 60_000;
  const retention = 2 * lookback;
  const limit = 3500;
  const prefix = "pulseCard:";
  const records = new Map();
  const groups = new Map();
  const pending = new Set();
  let saveTimer;

  function index(item) {
    records.set(item.id, item);
    if (!item.group) return;
    if (!groups.has(item.group)) groups.set(item.group, new Set());
    groups.get(item.group).add(item);
  }

  function forget(item) {
    records.delete(item.id);
    pending.add(item.id);
    const siblings = groups.get(item.group);
    siblings?.delete(item);
    if (siblings?.size === 0) groups.delete(item.group);
  }

  function expire(now) {
    for (const item of records.values()) {
      if (item.last > now - retention && records.size <= limit) break;
      forget(item);
    }
  }

  const restored = chrome.storage.session.get(null).then(saved => {
    // Ignore pre-1.10 entries keyed by ticker and name, even on a hot update.
    const snapshot = Object.entries(saved).filter(([key, item]) =>
      key.startsWith(prefix) && Object.hasOwn(item, "timeRank")).map(([, item]) => item);
    for (const item of snapshot.sort((a, b) => a.last - b.last || a.order - b.order)) index(item);
    expire(Date.now());
  });

  function persist() {
    if (saveTimer || !pending.size) return;
    saveTimer = setTimeout(() => {
      saveTimer = null;
      // Only write changed mints. Rapid price updates never enter this queue.
      const updates = {};
      const removed = [];
      for (const id of pending) {
        const item = records.get(id);
        if (item) updates[prefix + id] = item;
        else removed.push(prefix + id);
      }
      pending.clear();
      if (removed.length) chrome.storage.session.remove(removed);
      if (Object.keys(updates).length) chrome.storage.session.set(updates);
    }, 500);
  }

  function normalized(text) {
    return text.normalize("NFKC").replace(/[\u200B-\u200D\uFEFF]/g, "").trim().replace(/\s+/gu, " ").toLowerCase();
  }

  function groupOf(row, previous) {
    const postPrefix = row.chain + ":x:";
    if (typeof row.post === "string" && /^[1-9]\d{0,19}$/.test(row.post)) return postPrefix + row.post;
    // Another column may show the same mint before its social link mounts.
    if (!row.clearPost && previous?.group.startsWith(postPrefix)) return previous.group;
    // Several conflicting permalinks are not evidence that the card has no post.
    if (row.post === null) return "";
    const ticker = normalized(row.ticker || previous?.ticker || "");
    const name = normalized(row.name || previous?.name || "");
    return ticker && name ? row.chain + ":text:" + JSON.stringify([ticker, name]) : "";
  }

  function changeGroup(item, group, touched) {
    const old = groups.get(item.group);
    if (old) {
      old.delete(item);
      if (!old.size) groups.delete(item.group);
      else {
        // A corrected link or label invalidates evidence from that address, unlike
        // scrolling an otherwise valid card out of view.
        for (const other of old) {
          if (other.origin?.id !== item.id && !other.hasRepeat) continue;
          other.origin = null;
          other.hasRepeat = false;
          pending.add(other.id);
        }
        touched.add(item.group);
      }
    }
    item.group = group;
    item.hasRepeat = false;
    item.origin = null;
    index(item);
    pending.add(item.id);
  }

  function classify(group, changed, now) {
    // The five-minute window applies to observations. Launch times only tell
    // us which of the distinct mints came first, including on a cold snapshot.
    const cutoff = now - lookback;
    const recent = [];
    let first;
    for (const item of groups.get(group) ?? []) {
      if (item.last < cutoff) continue;
      recent.push(item);
      changed.add(item);
      if (!first || item.created < first.created ||
          (item.created === first.created && item.order < first.order)) first = item;
    }
    if (recent.length < 2) return;

    // A repeat may outlive its original in the scrolling feed. Keep that
    // earlier reference unless the original is here with better timing data.
    let origin = { id: first.id, at: first.created, quote: first.quote, mint: first.mint,
      ticker: first.ticker, name: first.name };
    for (const { origin: prior } of recent) {
      if (prior && prior.at < origin.at && (records.get(prior.id)?.last ?? 0) < cutoff) origin = prior;
    }
    for (const item of recent) {
      const isFirst = item.id === origin.id;
      const next = isFirst ? null : origin;
      if (item.hasRepeat === isFirst && item.origin?.id === next?.id && item.origin?.at === next?.at &&
          item.origin?.ticker === next?.ticker && item.origin?.name === next?.name &&
          item.origin?.quote === next?.quote && item.origin?.mint === next?.mint) continue;
      item.hasRepeat = isFirst;
      item.origin = next;
      pending.add(item.id);
    }
  }

  function previousText(before, after) {
    return before && after && normalized(before) !== normalized(after) ? before : "";
  }

  function result(item) {
    const from = item.origin?.quote;
    return {
      id: item.id, kind: item.origin ? "vamp" : item.hasRepeat ? "original" :
        item.ticker || item.name || item.group ? "new" : "",
      tickerFrom: previousText(item.origin?.ticker, item.ticker),
      nameFrom: previousText(item.origin?.name, item.name),
      pair: from && item.quote && from !== item.quote ? [
        { symbol: from, mint: item.origin.mint }, { symbol: item.quote, mint: item.mint }
      ] : null,
      migratedAt: item.migratedAt || 0, graduated: Boolean(item.graduated)
    };
  }

  async function update(rows, visibleSince) {
    await restored;
    const now = Date.now();
    expire(now);
    const changed = new Set();
    const touched = new Set();
    let chime = false;
    for (const [position, row] of rows.entries()) {
      const id = row.chain + ":" + row.address;
      let item = records.get(id);
      const group = groupOf(row, item);
      if (!item) {
        item = { id, group, quote: row.quote, mint: row.mint, rank: row.rank, ticker: row.ticker, name: row.name,
          created: row.created || now, timeRank: row.timeRank || 0, last: now, order: now * 1000 + position };
        index(item);
        pending.add(id);
      } else {
        // Axiom can mount the timer before it supplies the original launch date.
        if (row.created && row.timeRank > (item.timeRank || 0)) {
          item.created = row.created;
          item.timeRank = row.timeRank;
          pending.add(id);
        }
        if (group !== item.group) changeGroup(item, group, touched);
        for (const field of ["ticker", "name"]) {
          if (!row[field] || row[field] === item[field]) continue;
          item[field] = row[field];
          pending.add(id);
        }
        if (row.quote && (!item.quote || row.rank > (item.rank || 0) ||
            (row.quote === item.quote && !item.mint && row.mint) ||
            (row.column === "newPairs" && row.rank === item.rank && row.quote !== item.quote))) {
          const same = row.quote === item.quote;
          item.mint = row.mint || (same ? item.mint : "");
          item.rank = same ? Math.max(item.rank || 0, row.rank) : row.rank;
          item.quote = row.quote;
          pending.add(id);
        }
        if (now - item.last >= 30_000) {
          records.delete(id);
          item.last = now;
          records.set(id, item);
          pending.add(id);
        }
      }
      if (row.column === "migrated" && !item.graduated) {
        // Even the first row in a previously empty Migrated column can be
        // a real transition from Final Stretch in this same visible session.
        const transition = visibleSince > 0 && item.seenBefore >= visibleSince && item.seenBefore < now;
        const live = visibleSince > 0 && (!row.snapshot || transition);
        item.graduated = true;
        // Some rows still show the token's age when they change columns.
        // Use the observed transition only if there is no distinct pair time.
        const oldAge = transition && Math.abs(row.pairTime - item.created) < 1500;
        item.migratedAt = row.migratedAt || (!oldAge && row.pairTime) || (transition ? now : 0);
        if (live && item.migratedAt >= visibleSince - 1000 && now - item.migratedAt < 10_000) chime = true;
        pending.add(id);
      } else if (row.column !== "migrated" && visibleSince && (!item.seenBefore || item.seenBefore < visibleSince)) {
        item.seenBefore = now;
        pending.add(id);
      }
      if (item.group) touched.add(item.group);
      else changed.add(item);
    }
    for (const group of touched) classify(group, changed, now);
    expire(now);
    persist();
    return { updates: [...changed].map(result), chime };
  }

  return { update };
})();
