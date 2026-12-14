"use strict";

function PulseWallets(t) {
  const api = globalThis.browser ?? chrome;
  const el = id => document.getElementById(id);
  const list = el("wallet-list");
  const search = el("wallet-search");
  const all = el("wallet-all");
  const empty = el("wallet-empty");
  const entries = new Map();
  let muted = new Set();
  let revision = "";
  let status = "";

  function reflect() {
    let count = 0;
    for (const [key, { checkbox }] of entries) {
      checkbox.checked = !muted.has(key);
      if (checkbox.checked) count++;
    }
    el("wallet-total").textContent = count + " / " + entries.size;
    all.disabled = count === entries.size;
  }

  function filter() {
    const query = search.value.trim().toLowerCase();
    let matches = 0;
    for (const { row, keywords } of entries.values()) {
      row.hidden = !keywords.includes(query);
      if (!row.hidden) matches++;
    }
    empty.hidden = matches > 0;
    if (!matches) empty.textContent = entries.size ? t("walletMissing") : status;
  }

  function add(wallet, fragment) {
    const { chain, address, name, emoji } = wallet;
    const key = PulseSettings.walletKey(chain, address);
    if (entries.has(key)) return;
    const row = document.createElement("label");
    row.className = "wallet-entry";
    row.title = address;
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.value = key;
    function span(className, text) {
      const node = document.createElement("span");
      node.className = className;
      node.textContent = text;
      return node;
    }
    const avatar = span("wallet-avatar", emoji || "👤");
    const identity = span("wallet-identity", "");
    const nickname = span("wallet-name", name);
    nickname.dir = "auto";
    identity.append(nickname, span("wallet-address", address.slice(0, 6) + "…" + address.slice(-5)));
    const network = span("wallet-chain", chain === "sol" ? "SOL" : "BASE");
    network.dataset.chain = chain;
    row.append(avatar, identity, network, checkbox);
    entries.set(key, { row, checkbox, keywords: [name, address, emoji, chain].join(" ").toLowerCase() });
    fragment.append(row);
  }

  function update(info, message) {
    status = message;
    if (info?.walletVersion && info.walletVersion === revision) {
      if (!entries.size) empty.textContent = status;
      return;
    }
    const rows = Array.isArray(info?.wallets) ? info.wallets : [];
    revision = Array.isArray(info?.wallets) ? info.walletVersion : "";
    if (!revision && info?.walletVersion) status = t("notConnected");
    const focused = list.contains(document.activeElement) ? document.activeElement.value : null;
    const top = list.scrollTop;
    entries.clear();
    const fragment = document.createDocumentFragment();
    for (const wallet of rows) add(wallet, fragment);
    list.replaceChildren(fragment);
    reflect();
    filter();
    if (focused) entries.get(focused)?.checkbox.focus({ preventScroll: true });
    list.scrollTop = top;
  }

  async function change(keys, enabled) {
    el("wallet-error").hidden = true;
    try {
      // Serialize read/modify/write across popup and panel. Store only opt-outs.
      await navigator.locks.request("pulse-wallet-preferences", async () => {
        const next = PulseSettings.muted(await api.storage.local.get("mutedWallets"));
        for (const key of keys) {
          if (enabled) next.delete(key);
          else next.add(key);
        }
        if (next.size) await api.storage.local.set({ mutedWallets: [...next] });
        else await api.storage.local.remove("mutedWallets");
      });
    } catch {
      reflect();
      el("wallet-error").textContent = t("saveError");
      el("wallet-error").hidden = false;
    }
  }

  function translate() {
    search.placeholder = t("walletPlaceholder");
    if (!entries.size) status = t("loading");
    filter();
  }

  function clear() {
    search.value = "";
    update(null, t("loading"));
    el("wallet-error").hidden = true;
  }

  PulseSettings.watch(["mutedWallets"], saved => {
    muted = PulseSettings.muted(saved);
    reflect();
  });
  search.addEventListener("input", () => { filter(); list.scrollTop = 0; });
  list.addEventListener("change", event => {
    const key = event.target.value;
    if (entries.has(key)) void change([key], event.target.checked);
  });
  all.addEventListener("click", () => { void change([...entries.keys()], true); });
  return { update, translate, clear, get revision() { return revision; } };
}
