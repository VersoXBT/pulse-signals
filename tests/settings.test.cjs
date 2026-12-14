"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");

const script = fs.readFileSync(path.join(__dirname, "..", "extension", "settings.js"), "utf8");
const { read } = vm.runInNewContext(script + "\nPulseSettings;");

test("a fresh install uses Soft echo for buys and Bear slam for sells", () => {
  const { buy, sell } = read();
  assert.equal(buy.effect, "echo");
  assert.equal(sell.effect, "bear");
});

test("saved per-side and legacy choices survive a change of defaults", () => {
  const existing = read({ "buy.effect": "rise", "sell.effect": "whale" });
  assert.equal(existing.buy.effect, "rise");
  assert.equal(existing.sell.effect, "whale");
  const oneSide = read({ "sell.effect": "slide" });
  assert.equal(oneSide.buy.effect, "echo");
  assert.equal(oneSide.sell.effect, "slide");
  const legacy = read({ settings: { effect: "focus" }, "buy.effect": "catflight" });
  assert.equal(legacy.buy.effect, "catflight");
  assert.equal(legacy.sell.effect, "focus");
});
