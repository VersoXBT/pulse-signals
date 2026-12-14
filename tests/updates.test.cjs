"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const script = fs.readFileSync(path.join(__dirname, "..", "extension", "updates.js"), "utf8");

function release(v) {
  return { tag_name: "v" + v, draft: false, prerelease: false,
    assets: [{ name: "axiom-pulse-signals-public-" + v + ".zip", state: "uploaded", size: 12 }] };
}

function fixture(automaticChecks = true) {
  const local = { automaticChecks };
  const ctx = { count: 0, release: release("1.12.0"), badge: "" };
  const runtime = {
    id: "demo",
    getManifest: () => ({ version: "1.9.9" }),
    getURL: p => "chrome-extension://demo/" + p,
    onStartup: { addListener: f => ctx.startup = f },
    onMessage: { addListener: f => ctx.listener = f }
  };
  const chrome = { runtime,
    storage: { local: { get: async keys => Object.fromEntries(keys.map(k => [k, local[k]])),
      set: async obj => Object.assign(local, obj) } },
    action: { setBadgeBackgroundColor: async () => {}, setBadgeText: async o => { ctx.badge = o.text; } }
  };
  async function fetch(url, options) {
    ctx.count++;
    ctx.request = { url, options };
    if (ctx.offline) throw new Error("Offline");
    return { ok: true, json: async () => ctx.release };
  }
  vm.runInNewContext(script, { chrome, fetch, AbortSignal });
  ctx.check = (manual = false) => new Promise(resolve => {
    ctx.listener({type: "apfx-check-release", manual},
      {id: "demo", url: runtime.getURL("popup.html?panel=1")}, resolve);
  });
  ctx.storage = local;
  return ctx;
}

test("single fixed GET, numeric comparison, simultaneous callers and 24-hour cache", async () => {
  const f = fixture();
  for (const result of await Promise.all([f.check(), f.check(), f.check()])) {
    assert.equal(result.available, "1.12.0");
  }
  const {url, options} = f.request;
  assert.equal(url, "https://api.github.com/repos/VersoXBT/pulse-signals/releases/latest");
  assert.equal(options.credentials, "omit");
  assert.equal(options.referrerPolicy, "no-referrer");
  assert.equal(options.redirect, "error");
  assert.equal(options.method, "GET");
  assert.equal(options.body, undefined);
  assert.equal(options.headers, undefined);
  assert.equal(f.badge, "↑");
  await f.check();
  assert.equal(f.count, 1);
  f.storage.releaseCheck.time -= 86400001;
  await f.check();
  assert.equal(f.count, 2);
});

test("opt out blocks automatic checks, explicit check works and failures preserve known updates", async () => {
  const f = fixture(false);
  await f.check();
  assert.equal(f.count, 0);
  assert.equal((await f.check(true)).available, "1.12.0");
  f.offline = true;
  const result = await f.check(true);
  assert.ok(result.failed);
  assert.equal(result.available, "1.12.0");
  assert.equal(f.count, 2);
});

test("no prompts for older, equal, draft, malformed, incomplete or prerelease builds", async () => {
  for (const data of [release("1.9.8"), release("1.9.9"), release("1.2.10"), release("1.12.0-beta"),
    release("evil.example"), release("2.0.0\n"), release("999999.0.0"),
    {...release("9.0.0"), prerelease:true}, {...release("9.0.0"), draft:true},
    {...release("9.0.0"), assets:[]}, {...release("9.0.0"),assets:release("3.0.0").assets}]) {
    const f = fixture();
    f.release = data;
    assert.equal((await f.check()).available, "");
    assert.equal(f.badge, "");
  }
});

test("a content script cannot request a manual check", () => {
  const f = fixture();
  assert.equal(f.listener({type:"apfx-check-release",manual:true},
    {id:"demo",tab:{},origin:"https://axiom.trade",url:"https://axiom.trade/pulse"},()=>{}), undefined);
  assert.equal(f.count,0);
});
