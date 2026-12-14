"use strict";
importScripts("settings.js", "card-history.js", "updates.js");

// Chromium-specific playback adapter. The tracker and renderer use WebExtensions
// content scripts and do not depend on a background page.
let creating;
let lastPlay = 0;
let preferences;
const clips = {};
const revisions = { buy: crypto.randomUUID(), sell: crypto.randomUUID() };
let playingSide = null;
let playingWallet = null;
let playingGroup = false;
let muted = new Set();
let sequence = 0;
const loaded = PulseSettings.watch([...PulseSettings.keys, ...Object.values(PulseSettings.clipKeys), "mutedWallets"], (saved, changed) => {
  const previous = preferences;
  if (!previous || changed.includes("mutedWallets")) muted = PulseSettings.muted(saved);
  preferences = PulseSettings.read(saved);
  for (const side of PulseSettings.sides) {
    const key = PulseSettings.clipKeys[side];
    clips[side] = saved[key] ?? null;
    if (changed.includes(key)) revisions[side] = crypto.randomUUID();
  }
  if (previous?.enabled && previous.sound && previous.migrationSound &&
      !(preferences.enabled && preferences.sound && preferences.migrationSound)) {
    chrome.runtime.sendMessage({ type: "apfx-migration-stop" }).catch(() => {});
  }
  if (!previous || !playingSide) return;
  if (!preferences.sound || muted.has(playingWallet) || (playingGroup && !preferences.groupAlerts) ||
      (previous.enabled && !preferences.enabled) ||
      previous[playingSide].soundPreset !== preferences[playingSide].soundPreset ||
      changed.includes(PulseSettings.clipKeys[playingSide])) {
    playingSide = null;
    playingWallet = null;
    playingGroup = false;
    sequence++;
    chrome.runtime.sendMessage({ type: "apfx-audio-stop" }).catch(() => {});
  }
});

async function ensureAudioDocument() {
  const url = chrome.runtime.getURL("offscreen.html");
  const contexts = await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"], documentUrls: [url] });
  if (contexts.length) return;
  creating ??= chrome.offscreen.createDocument({
    url, reasons: ["AUDIO_PLAYBACK"], justification: "Play trade and migration sounds on Pulse when enabled."
  }).finally(() => { creating = null; });
  await creating;
}

async function play(side, demo, walletKey, group) {
  await loaded;
  if ((!demo && (!preferences.enabled || muted.has(walletKey) || (group && !preferences.groupAlerts))) || !preferences.sound) return;
  if (!demo && Date.now() - lastPlay < 140) return;
  lastPlay = Date.now();
  playingSide = side;
  playingWallet = demo ? null : walletKey;
  playingGroup = group;
  const ticket = ++sequence;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await ensureAudioDocument();
      if (sequence !== ticket) return;
      const clip = clips[side];
      const preset = PulseSettings.soundChoice(preferences[side], clip);
      const message = { type: "apfx-audio-document", side, preset, revision: revisions[side] };
      const reply = await chrome.runtime.sendMessage(message);
      if (reply === "need-clip" && sequence === ticket) {
        await chrome.runtime.sendMessage({ ...message, clip });
      }
      return;
    } catch { /* The browser may have just retired the idle audio document. */ }
  }
}

async function updateCards(message) {
  await loaded;
  if (!preferences.enabled) return [];
  const { updates, chime } = await PulseHistory.update(message.rows, message.visibleSince);
  if (chime && preferences.enabled && preferences.sound && preferences.migrationSound) {
    ensureAudioDocument().then(() => {
      if (preferences.enabled && preferences.sound && preferences.migrationSound) {
        return chrome.runtime.sendMessage({ type: "apfx-migration-audio" });
      }
    }).catch(() => {});
  }
  return updates;
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (!sender.tab || sender.id !== chrome.runtime.id || sender.origin !== "https://axiom.trade") return;
  if (message?.type === "apfx-cards" && Array.isArray(message.rows)) {
    updateCards(message).then(reply, () => reply(null));
    return true;
  }
  if (message?.type !== "apfx-play" || !["buy", "sell"].includes(message.side)) return;
  play(message.side, message.demo === true, message.walletKey, message.group === true).then(() => reply(true), () => reply(false));
  return true;
});
