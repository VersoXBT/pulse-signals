"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const script = fs.readFileSync(path.join(__dirname, "../extension/bridge.js"), "utf8");
const workerPath = "/workers/eucalyptus-unified.shared-worker.v1.js";
const socketURL = "wss://eucalyptus-unified.axiom.trade/ws";
const wallet = "P".repeat(42);
const mint = "S".repeat(42);

async function fixture() {
  const document = new EventTarget();
  const window = {
    __AXIOM_DPL_ID__: "build-42",
    __WORKER_URLS__: { EUCALYPTUS_UNIFIED: "/assets/tracker.js?v=42" },
    SharedWorker: class extends EventTarget { port = new EventTarget(); },
    WebSocket: class extends EventTarget {
      constructor(url) { super(); this.url = url; }
    },
    async fetch() {
      return { ok: true, clone: () => ({ json: async () => ({ trackedWallets: [[wallet, "Demo", ""]] }) }) };
    }
  };
  const log = { trades: [] };
  document.addEventListener("pulse-signals:state", e => { log.state = JSON.parse(e.detail); });
  document.addEventListener("pulse-signals:trades", e => log.trades.push(...JSON.parse(e.detail)));
  vm.runInNewContext(script, {
    window, document, URL, Event, CustomEvent, location: new URL("https://axiom.trade/pulse"),
    setTimeout: () => 0, clearTimeout() {}
  });
  document.dispatchEvent(new CustomEvent("pulse-signals:observe", { detail: "sol" }));
  await window.fetch("https://sol-api1.axiom.trade/tracked-wallets");
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(log.state.chains[0].count, 1);
  assert.equal(log.state.source, "");
  return { window, log };
}

function message(target, data) {
  target.dispatchEvent(new MessageEvent("message", { data }));
}

function frame(side) {
  const row = Array(44).fill(null);
  row.splice(0, 7, 1, Date.now(), wallet, String(side).repeat(84), side, mint, mint);
  row[11] = 1.25;
  return { kind: "frame", text: JSON.stringify([8, [row]]) };
}

test("deployment-scoped tracker delivers buys and sells across reconnects", async () => {
  const { window, log } = await fixture();
  const worker = new window.SharedWorker(window.__WORKER_URLS__.EUCALYPTUS_UNIFIED,
    { name: "eucalyptus-unified@" + window.__AXIOM_DPL_ID__ });
  const status = state => message(worker.port, { kind: "status", state });
  status("connecting");
  assert.equal(log.state.source, "");
  status("open");
  assert.equal(log.state.source, "worker");
  message(worker.port, frame(2));
  status("closed");
  assert.equal(log.state.source, "");
  status("open");
  message(worker.port, frame(4));
  assert.deepEqual(log.trades.map(t => [t.side, t.name, t.amount]), [["buy", "Demo", 1.25], ["sell", "Demo", 1.25]]);
});

test("ignore unrelated workers, stale build names and lookalike sockets", async () => {
  const { window, log } = await fixture();
  for (const [url, name] of [
    [workerPath, "eucalyptus-unified@old"],
    [workerPath, "eucalyptus-unified@"],
    ["/workers/unrelated.js", "eucalyptus-unified@build-42"],
    ["https://example.org" + workerPath, "eucalyptus-unified"],
    [workerPath, "unrelated@build-42"]
  ]) {
    const worker = new window.SharedWorker(url, { name });
    message(worker.port, frame(2));
  }
  const socket = new window.WebSocket(socketURL + "/other");
  socket.dispatchEvent(new Event("open"));
  message(socket, frame(2).text);
  assert.equal(log.state.source, "");
  assert.equal(log.trades.length, 0);
});

test("legacy worker, concurrent socket fallback and delayed close from a replaced socket", async () => {
  const { window, log } = await fixture();
  delete window.__AXIOM_DPL_ID__;
  const worker = new window.SharedWorker(workerPath, "eucalyptus-unified");
  message(worker.port, frame(2));
  assert.equal(log.state.source, "worker");
  const socket = new window.WebSocket(socketURL);
  socket.dispatchEvent(new Event("open"));
  worker.dispatchEvent(new Event("error"));
  assert.equal(log.state.source, "socket");
  const next = new window.WebSocket(socketURL + "?view=8");
  next.dispatchEvent(new Event("open"));
  socket.dispatchEvent(new Event("close"));
  assert.equal(log.state.source, "socket");
  message(next, frame(4).text);
  assert.deepEqual(log.trades.map(t => t.side), ["buy", "sell"]);
  next.dispatchEvent(new Event("close"));
  assert.equal(log.state.source, "");
});
