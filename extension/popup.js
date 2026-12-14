(() => {
  "use strict";
  const api = globalThis.browser ?? chrome;
  const el = id => document.getElementById(id);
  const toggles = ["enabled", "sound", "showEmoji", "showName", "showAmount", "fullMotion",
    "markLaunches", "showQuote", "showTextChanges", "migrationGlow", "migrationSound", "groupAlerts"];
  const inPanel = new URLSearchParams(location.search).has("panel");
  document.documentElement.dataset.surface = inPanel ? "panel" : "popup";
  const sections = ["trades", "feed", "wallets", "help"];
  let section = "trades";
  let windowId;
  const reloadKey = "extensionReloadTarget";
  let settings = PulseSettings.read();
  let side = "buy";
  const clips = {};
  let candidate = null;
  let importId = 0;
  let statusId = 0;
  let migrationTimer;
  let pendingWrite = Promise.resolve();
  let release = {};
  const t = (key, value) => PulseMessages.text(settings.language, key, value);
  const seconds = value => value.toLocaleString(settings.language, { maximumFractionDigits: 2 }) +
    (settings.language === "ru" ? " с" : " s");
  const wallets = PulseWallets(t);
  const placement = PulsePlacement(value => saveField("placement", value));
  const picker = PulsePicker({
    t,
    audition(id, value) {
      if (id === "effect") return preview(true, value);
      return PulseAudio.play(clips[side], side, value);
    },
    restore(id) {
      if (id === "effect") preview();
      else PulseAudio.stop();
    }
  });

  function localize() {
    picker.close();
    document.documentElement.lang = settings.language;
    el("language").value = settings.language;
    el("language-code").textContent = settings.language.toUpperCase();
    for (const node of document.querySelectorAll("[data-i18n]")) node.textContent = t(node.dataset.i18n);
    for (const node of document.querySelectorAll("[data-aria]")) node.setAttribute("aria-label", t(node.dataset.aria));
    for (const node of document.querySelectorAll("[data-tip]")) {
      node.title = t(node.dataset.tip);
      node.setAttribute("aria-label", node.title);
    }
    el("effect").replaceChildren();
    for (const [label, entries] of Object.entries(PulseSettings.effects)) {
      const group = document.createElement("optgroup");
      group.label = t(label);
      for (const id of entries) group.append(new Option(t(id), id));
      el("effect").append(group);
    }
    el("sound-preset").replaceChildren();
    const groups = new Map();
    for (const [id, preset] of Object.entries(PulseSettings.sounds)) {
      const name = preset.group ?? "signals";
      if (!groups.has(name)) {
        const group = document.createElement("optgroup");
        group.label = t(name);
        groups.set(name, group);
        el("sound-preset").append(group);
      }
      groups.get(name).append(new Option(t(PulseMessages.soundKey(id)), id));
    }
    if (candidate) rangeLabel();
    wallets.translate();
    showRelease();
  }

  function showRelease() {
    const newer = release.available && /^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(release.available);
    el("new-release").hidden = !newer;
    el("release-title").textContent = newer ? t("newVersion", release.available) : "";
    el("update-result").textContent = el("check-now").disabled ? t("checkPending") :
      release.failed ? t("checkFailed") : newer ? t("newVersion", release.available) :
      release.checked ? t("checkOk") : !el("auto-check").checked ? t("checkOff") : "";
  }

  async function checkRelease(manual = false) {
    if (el("check-now").disabled) return;
    el("check-now").disabled = true;
    showRelease();
    try {
      release = await api.runtime.sendMessage({ type: "apfx-check-release", manual }) || { failed: true };
    } catch { release = { ...release, failed: true }; }
    el("check-now").disabled = false;
    showRelease();
  }

  function setupUpdates(automatic) {
    const toggle = el("auto-check");
    toggle.checked = automatic !== false;
    el("check-now").addEventListener("click", () => void checkRelease(true));
    toggle.addEventListener("change", async () => {
      try { await api.storage.local.set({ automaticChecks: toggle.checked }); }
      catch { toggle.checked = !toggle.checked; el("update-result").textContent = t("saveError"); }
    });
    api.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes.automaticChecks) toggle.checked = changes.automaticChecks.newValue !== false;
      if (changes.automaticChecks || changes.releaseCheck) void checkRelease();
    });
    void checkRelease();
    if (inPanel) setInterval(() => void checkRelease(), 3600000);
  }

  function saveValues(values) {
    pendingWrite = api.storage.local.set(values);
    pendingWrite.catch(() => { el("test-status").textContent = t("saveError"); });
    return pendingWrite;
  }

  function saveField(field, value) {
    settings[side][field] = value;
    return saveValues({ [side + "." + field]: value });
  }

  function preview(animate = false, trial = "") {
    const box = el("sample");
    const profile = settings[side];
    const options = trial ? { ...settings, [side]: { ...profile, effect: trial, durationMs: profile.durationMs || 1650 } } : settings;
    el("replay").disabled = !settings[side].durationMs && !settings.sound;
    if (options[side].durationMs === 0) {
      placement.bind(null);
      box.textContent = t("noVisual");
      return;
    }
    const layer = PulseBadge.layer(PulseBadge.example(side), options, { sample: true, still: !animate });
    if (animate) {
      layer.querySelector(".apfx-chip").addEventListener("animationend", () => layer.setAttribute("data-still", ""), { once: true });
    } else layer.setAttribute("data-still", "");
    box.replaceChildren(layer);
    placement.bind(trial ? null : layer, profile.placement);
  }

  async function testOnPulse() {
    const button = el("test");
    const result = el("test-status");
    const target = side;
    const profile = settings[target];
    const snapshot = {
      language: settings.language,
      [target + ".effect"]: profile.effect, [target + ".durationMs"]: profile.durationMs,
      [target + ".placement"]: profile.placement,
      showEmoji: settings.showEmoji, showName: settings.showName, showAmount: settings.showAmount, sound: settings.sound
    };
    button.disabled = true;
    try {
      await pendingWrite;
      const [tab] = await api.tabs.query({ active: true, currentWindow: true });
      const page = await api.tabs.sendMessage(tab.id, { type: "apfx-status" });
      if (!page?.pulse) { result.textContent = t("testOpen"); return; }
      if (page.version !== PulseSettings.version) { result.textContent = t("refresh"); return; }
      const info = await api.tabs.sendMessage(tab.id, {
        type: "apfx-test", side: target, version: PulseSettings.version, preview: snapshot
      });
      if (info?.artError) result.textContent = t("noArt");
      else if (!info?.pulse) result.textContent = info?.stale ? t("refresh") : t("testOpen");
      else if (info.version !== PulseSettings.version) result.textContent = t("refresh");
      else if (info.effect !== snapshot[target + ".effect"]) result.textContent = t("testFailed");
      else if (!info.count) result.textContent = t("noCards");
      else if (!info.visual) result.textContent = info.sound ? t("justSound") : t("bothOff");
      else {
        result.textContent = t("tested", info.count);
        if (!inPanel && api.extension?.getViews?.({ type: "popup" }).includes(window)) window.close();
      }
    } catch { result.textContent = t("notConnected"); }
    finally { button.disabled = false; }
  }

  async function status() {
    const version = ++statusId;
    let message = t("open");
    let state = "";
    let snapshot;
    if (!settings.enabled) message = t("disabled");
    else {
      try {
        const [tab] = await api.tabs.query({ active: true, currentWindow: true });
        const request = { type: "apfx-status" };
        if (section === "wallets") request.walletsSince = wallets.revision;
        const info = await api.tabs.sendMessage(tab.id, request);
        if (info?.pulse && info.version !== PulseSettings.version) {
          message = t("refresh");
          state = "wait";
        } else if (info?.pulse) {
          snapshot = info;
          const failure = info.chains.find(item => item.error);
          const count = info.chains.reduce((sum, item) => sum + (item.count ?? 0), 0);
          if (!info.chains.length) message = t("network");
          else if (failure) {
            const chain = failure.chain === "sol" ? "Solana" : "Base";
            message = failure.error === "auth" ? t("login") : t("error", chain);
          } else if (info.chains.some(item => item.count === null)) message = t("loading");
          else if (!count) message = t("empty");
          else if (!info.source) message = t("waiting", count);
          else { message = t(count === 1 ? "single" : "connected", count); state = "ok"; }
          if (!state) state = "wait";
        }
      } catch { message = t("notConnected"); }
    }
    if (version === statusId) {
      el("status").textContent = message;
      el("status").dataset.state = state;
      const groups = settings.enabled && settings.groupAlerts;
      const ready = groups && snapshot?.groupState === "ready";
      const groupText = !groups ? "groupPaused" : ready ? "groupReady" :
        snapshot?.groupState === "filtered" ? "groupFiltered" : "groupClosed";
      el("group-state").textContent = t(groupText);
      el("group-state").toggleAttribute("data-connected", ready);
      if (section === "wallets") wallets.update(snapshot, message);
    }
  }

  function reflectClip(message) {
    const clip = clips[side];
    const select = el("sound-preset");
    let custom = select.querySelector('option[value="custom"]');
    if (clip) {
      if (!custom) { custom = new Option("", "custom"); select.add(custom); }
      custom.text = clip.name;
    } else custom?.remove();
    select.value = PulseSettings.soundChoice(settings[side], clip);
    picker.sync("sound-preset");
    el("file-name").textContent = candidate?.name || clip?.name || "";
    el("file-name").title = el("file-name").textContent;
    el("reset").hidden = select.value !== "custom" || Boolean(candidate);
    el("crop").hidden = !candidate;
    el("notice").textContent = message || (select.value === "custom" ? t("duration") + " · " + seconds(clip.seconds) : t("custom"));
  }

  function durationLabel() {
    el("duration").style.setProperty("--fill", el("duration").valueAsNumber / 3 * 100 + "%");
    const text = seconds(el("duration").valueAsNumber);
    el("duration-label").value = text;
    el("duration").setAttribute("aria-valuetext", text);
  }

  function reflectSide(animate = false) {
    picker.close();
    for (const action of PulseSettings.sides) el(action).setAttribute("aria-pressed", String(side === action));
    el("sound-title").textContent = side === "buy" ? t("buyAudio") : t("sellAudio");
    el("effect").value = settings[side].effect;
    picker.sync("effect");
    el("duration").value = String(settings[side].durationMs / 1000);
    el("test-status").textContent = t("testInfo");
    durationLabel();
    reflectClip();
    preview(animate);
  }

  function showPanel(panel) {
    picker.close();
    const previous = section;
    section = sections.includes(panel) ? panel : "trades";
    for (const name of sections) {
      el(name + "-tab").setAttribute("aria-pressed", String(name === section));
      el(name + "-panel").hidden = name !== section;
    }
    el("sound").closest(".shared").hidden = section === "help" || section === "wallets";
    if (previous !== section && (previous === "wallets" || section === "wallets")) {
      wallets.clear();
      void status();
    }
    if (section !== "trades") PulseAudio.stop();
    else preview();
    if (section !== "feed") PulseAudio.stopMigration();
  }

  function reflectFeed() {
    el("showQuote").disabled = !settings.markLaunches;
    el("showTextChanges").disabled = !settings.markLaunches;
    PulseQuotes.render(el("delta-example"), "sol", settings.markLaunches && settings.showQuote
      ? [{ symbol: "SOL" }, { symbol: "WBTC" }] : null);
    el("sample-border").hidden = !settings.migrationGlow;
    el("sample-border").toggleAttribute("data-full-motion", settings.fullMotion);
    el("migration-result").textContent = !settings.sound ? t("allMuted") :
      settings.migrationSound ? t("oneChime") : t("chimeOff");
    el("try-migration").disabled = !(settings.migrationGlow || settings.sound && settings.migrationSound);
  }

  function tryMigration() {
    clearTimeout(migrationTimer);
    el("sample-column").textContent = "Migrated";
    el("sample-border").dataset.apfxGlow = "migrated";
    if (settings.sound && settings.migrationSound) {
      PulseAudio.migration().catch(() => { el("migration-result").textContent = t("playbackError"); });
    }
    migrationTimer = setTimeout(() => {
      el("sample-column").textContent = "Final Stretch";
      el("sample-border").dataset.apfxGlow = "final";
    }, 10_000);
  }

  function rangeLabel() {
    const start = Number(el("offset").value);
    el("range-label").textContent = seconds(start) + " – " + seconds(start + 5);
  }

  async function setClip(target, clip, preset) {
    const previousClip = clips[target];
    const previousPreset = settings[target].soundPreset;
    clips[target] = clip;
    settings[target].soundPreset = preset;
    try {
      await saveValues({ [PulseSettings.clipKeys[target]]: clip, [target + ".soundPreset"]: preset });
    } catch (error) {
      if (clips[target] === clip) {
        clips[target] = previousClip;
        if (settings[target].soundPreset === preset) settings[target].soundPreset = previousPreset;
      }
      throw error;
    }
  }

  async function persist(buffer, start, name, id) {
    const target = side;
    const next = { ...await PulseAudio.trim(buffer, start), name: name.slice(0, 130) };
    if (id !== importId) return;
    await setClip(target, next, "custom");
    if (id !== importId) return;
    candidate = null;
    reflectClip();
  }

  async function choose(file) {
    if (!file) return;
    const id = ++importId;
    candidate = null;
    PulseAudio.stop();
    reflectClip(t("opening"));
    try {
      if (file.size > 24 * 1024 * 1024) { reflectClip(t("maxSize")); return; }
      const buffer = await PulseAudio.decode(await file.arrayBuffer());
      if (id !== importId) return;
      if (buffer.duration <= 5) await persist(buffer, 0, file.name, id);
      else {
        candidate = { buffer, name: file.name };
        el("offset").max = String(buffer.duration - 5);
        el("offset").value = "0";
        rangeLabel();
        reflectClip(t("chooseClip"));
      }
    } catch { if (id === importId) reflectClip(t("decodeError")); }
  }

  async function offerExtensionReload() {
    document.querySelector("main").hidden = true;
    document.querySelector(".utilities").hidden = true;
    const status = el("status");
    const button = el("reload-extension");
    const target = PulseSettings.version;
    const previous = await api.storage.local.get(reloadKey);
    status.dataset.state = "wait";
    status.textContent = previous[reloadKey] === target
      ? t("unpack", target)
      : t("update", target);
    button.hidden = false;
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        // A partial copy can leave _locales next to the previous manifest. If
        // reloaded in that state Chromium rejects the entire extension.
        const packaged = await fetch(api.runtime.getURL("manifest.json"), { cache: "no-store" }).then(r => r.json());
        if (packaged.version !== target || !packaged.default_locale) {
          status.textContent = t("unpack", target);
          button.disabled = false;
          return;
        }
        await api.storage.local.set({ [reloadKey]: target });
        api.runtime.reload();
      } catch {
        status.textContent = t("manual");
        button.disabled = false;
      }
    });
  }

  async function setupPanel(target) {
    const button = el("open-panel");
    windowId = (await api.windows.getCurrent()).id;
    if (inPanel) {
      button.hidden = true;
      showPanel(target?.windowId === windowId ? target.section : "trades");
      api.runtime.onMessage.addListener((message, sender) => {
        if (sender.id === api.runtime.id && message?.type === "apfx-section" && message.windowId === windowId) {
          showPanel(message.section);
        }
      });
      return;
    }
    button.disabled = false;
    button.addEventListener("click", async () => {
      const target = { section, windowId };
      // Keep open() in the click handler's activation, before any await.
      const saved = api.storage.local.set({ panelTarget: target });
      try {
        if (!api.sidePanel?.open) throw new Error("No panel");
        await api.sidePanel.open({ windowId });
        await saved;
        await api.runtime.sendMessage({ type: "apfx-section", ...target }).catch(() => {});
      } catch {
        await saved;
        await api.tabs.create({ url: api.runtime.getURL("popup.html?panel=1") });
      }
      if (api.extension?.getViews?.({ type: "popup" }).includes(window)) window.close();
    });
  }

  // Both surfaces can be open at once. Mirror external changes without saving
  // them back or interrupting previews triggered by this surface's own writes.
  function syncSettings(saved) {
    const tracked = new Set([...PulseSettings.keys, ...Object.values(PulseSettings.clipKeys), "menuSide"]);
    api.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      const keys = Object.keys(changes).filter(key => tracked.has(key));
      if (!keys.length) return;
      for (const key of keys) saved[key] = changes[key].newValue;
      const next = PulseSettings.read(saved);
      const nextSide = saved.menuSide === "sell" ? "sell" : "buy";
      let refresh = nextSide !== side || JSON.stringify(next) !== JSON.stringify(settings);
      for (const action of PulseSettings.sides) {
        const key = PulseSettings.clipKeys[action];
        if (keys.includes(key) && clips[action]?.data !== saved[key]?.data) {
          clips[action] = saved[key] ?? null;
          refresh = true;
        }
      }
      if (!refresh) return;
      if (side !== nextSide) { importId++; candidate = null; }
      const translate = settings.language !== next.language;
      settings = next;
      side = nextSide;
      if (!settings.sound || !settings.enabled) PulseAudio.stop();
      if (!settings.sound || !settings.enabled || !settings.migrationSound) PulseAudio.stopMigration();
      if (translate) localize();
      for (const id of toggles) el(id).checked = settings[id];
      reflectSide();
      reflectFeed();
      void status();
    });
  }

  async function init() {
    const saved = await api.storage.local.get([...PulseSettings.keys, ...Object.values(PulseSettings.clipKeys), "menuSide", "panelTarget", "automaticChecks", reloadKey]);
    settings = PulseSettings.read(saved);
    side = saved.menuSide === "sell" ? "sell" : "buy";
    if (!api.sidePanel?.open) el("open-panel").dataset.tip = "openTab";
    localize();
    const registered = api.runtime.getManifest().version;
    el("version").textContent = "v" + registered;
    if (registered !== PulseSettings.version) {
      await offerExtensionReload();
      return;
    }
    if (saved[reloadKey]) await api.storage.local.remove(reloadKey);
    setupUpdates(saved.automaticChecks);
    for (const action of PulseSettings.sides) clips[action] = saved[PulseSettings.clipKeys[action]] ?? null;
    await setupPanel(saved.panelTarget);
    syncSettings(saved);
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    function reflectMotion() { el("motion-settings").hidden = !motion.matches; preview(); }
    el("motion-settings").hidden = !motion.matches;
    motion.addEventListener("change", reflectMotion);
    el("sound-preset").addEventListener("change", () => {
      importId++;
      candidate = null;
      PulseAudio.stop();
      void saveField("soundPreset", el("sound-preset").value);
      reflectClip();
    });
    el("test").addEventListener("click", testOnPulse);
    el("replay").addEventListener("click", () => {
      preview(true);
      if (settings.sound) el("listen").click();
    });
    el("test").disabled = false;
    for (const id of sections) el(id + "-tab").addEventListener("click", () => showPanel(id));
    el("language").addEventListener("change", () => {
      settings.language = el("language").value;
      void saveValues({ language: settings.language });
      localize();
      reflectSide();
      reflectFeed();
      void status();
    });
    el("try-migration").addEventListener("click", tryMigration);
    for (const id of toggles) {
      el(id).checked = settings[id];
      el(id).addEventListener("change", () => {
        settings[id] = el(id).checked;
        void saveValues({ [id]: settings[id] });
        if (!settings.enabled || !settings.sound) PulseAudio.stop();
        if (!settings.enabled || !settings.sound || !settings.migrationSound) PulseAudio.stopMigration();
        reflectFeed();
        preview(true);
        void status();
      });
    }
    el("effect").addEventListener("change", () => {
      picker.sync("effect");
      void saveField("effect", el("effect").value);
      preview(true);
    });
    el("duration").addEventListener("input", () => {
      settings[side].durationMs = Math.round(el("duration").valueAsNumber * 1000);
      durationLabel();
      preview();
    });
    el("duration").addEventListener("change", () => {
      void saveField("durationMs", Math.round(el("duration").valueAsNumber * 1000));
      preview(true);
    });
    for (const action of PulseSettings.sides) {
      el(action).addEventListener("click", () => {
        if (side !== action) {
          importId++;
          candidate = null;
          PulseAudio.stop();
          side = action;
          void saveValues({ menuSide: side });
        }
        reflectSide(true);
      });
    }
    el("choose").addEventListener("click", () => el("file").click());
    el("file").addEventListener("change", () => {
      const file = el("file").files[0];
      el("file").value = "";
      void choose(file);
    });
    el("offset").addEventListener("input", rangeLabel);
    el("listen").addEventListener("click", async () => {
      const target = side;
      const id = importId;
      try {
        const preset = candidate ? "custom" : PulseSettings.soundChoice(settings[target], clips[target]);
        const audio = candidate ? await PulseAudio.trim(candidate.buffer, Number(el("offset").value)) : clips[target];
        if (id === importId) await PulseAudio.play(audio, target, preset);
      } catch { if (id === importId) el("notice").textContent = t("playbackError"); }
    });
    el("save").addEventListener("click", async () => {
      if (!candidate) return;
      el("save").disabled = true;
      try { await persist(candidate.buffer, Number(el("offset").value), candidate.name, importId); }
      catch { reflectClip(t("clipError")); }
      finally { el("save").disabled = false; }
    });
    el("cancel").addEventListener("click", () => {
      importId++;
      candidate = null;
      PulseAudio.stop();
      reflectClip();
    });
    el("reset").addEventListener("click", async () => {
      const target = side;
      const preset = target === "sell" ? PulseSettings.defaultSell : "tone";
      const id = ++importId;
      PulseAudio.stop();
      try {
        await setClip(target, null, preset);
        if (id === importId) reflectClip();
      } catch { if (id === importId) reflectClip(t("deleteError")); }
    });
    reflectSide();
    reflectFeed();
    void status();
    api.tabs.onActivated.addListener(info => {
      if (info.windowId !== windowId) return;
      if (section === "wallets") wallets.clear();
      void status();
    });
    setInterval(status, 1600);
  }
  void init();
})();
