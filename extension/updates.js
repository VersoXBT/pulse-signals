"use strict";

// Only a published release with the matching public ZIP can produce a notice.
// No code, URLs, release text or configuration from the response are used.
(() => {
  const url = "https://api.github.com/repos/VersoXBT/pulse-signals/releases/latest";
  const day = 86400000;
  const installed = chrome.runtime.getManifest().version;
  const local = chrome.storage.local;
  const valid = value => typeof value === "string" &&
    /^(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){2}$/.test(value) &&
    value.split(".").every(n => Number(n) <= 65535);

  function newer(version) {
    if (!valid(version)) return false;
    const a = version.split(".").map(Number), b = installed.split(".").map(Number);
    const i = a.findIndex((v, i) => v !== b[i]);
    return i !== -1 && a[i] > b[i];
  }

  async function latest() {
    const response = await fetch(url, {
      method: "GET", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
      cache: "no-store", signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw new Error("Release unavailable");
    const release = await response.json();
    const version = typeof release.tag_name === "string" && release.tag_name.startsWith("v")
      ? release.tag_name.slice(1) : "";
    if (!valid(version) || release.draft !== false || release.prerelease !== false ||
        !Array.isArray(release.assets) || !release.assets.some(asset =>
          asset?.name === "axiom-pulse-signals-public-" + version + ".zip" &&
          asset.state === "uploaded" && asset.size > 0)) throw new Error("Invalid release");
    return version;
  }

  async function check(manual) {
    const { automaticChecks = true, releaseCheck = {} } = await local.get(["automaticChecks", "releaseCheck"]);
    let { version, failed, time } = releaseCheck;
    const age = Date.now() - time;
    if (manual || (automaticChecks && !(age >= 0 && age < day))) {
      try {
        version = await latest();
        failed = false;
      } catch {
        // Keep a previously verified update even if GitHub is unavailable.
        failed = true;
      }
      time = Date.now();
      await local.set({ releaseCheck: { time, version: valid(version) ? version : "", failed } });
    }
    const available = newer(version);
    await chrome.action.setBadgeBackgroundColor({ color: "#465CDE" });
    await chrome.action.setBadgeText({ text: available ? "↑" : "" });
    return { available: available ? version : "", failed: Boolean(failed), checked: Boolean(time) };
  }

  let pending;
  function refresh(manual) {
    if (!pending) pending = check(manual).finally(() => { pending = null; });
    return pending;
  }

  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (message?.type !== "apfx-check-release" || sender.id !== chrome.runtime.id) return;
    if (sender.url?.split("?")[0] !== chrome.runtime.getURL("popup.html") &&
        !(sender.origin === "https://axiom.trade" && sender.tab && !message.manual)) return;
    refresh(message.manual === true).then(reply, () => reply({ failed: true }));
    return true;
  });
  chrome.runtime.onStartup.addListener(() => { refresh(false).catch(() => {}); });
})();
