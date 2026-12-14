"use strict";

// Chrome exposes only runtime messaging to offscreen documents.
const cached = {};
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || sender.tab) return;
  if (message?.type === "apfx-migration-stop") { PulseAudio.stopMigration(); return; }
  if (message?.type === "apfx-migration-audio") {
    PulseAudio.migration().then(() => reply(true), () => reply(false));
    return true;
  }
  if (message?.type === "apfx-audio-stop") { PulseAudio.stop(); return; }
  if (message?.type !== "apfx-audio-document" || !["buy", "sell"].includes(message.side)) return;
  if (Object.hasOwn(message, "clip")) {
    cached[message.side] = { revision: message.revision, clip: message.clip };
  } else if (message.preset === "custom" && cached[message.side]?.revision !== message.revision) {
    reply("need-clip");
    return;
  }
  PulseAudio.play(cached[message.side]?.clip, message.side, message.preset).then(() => reply(true), () => reply(false));
  return true;
});
