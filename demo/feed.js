"use strict";

// Fictional launches only. A repeat reuses the same story and artwork as
// the previous launch, but quotes a different asset. No tracker or storage.
function createDemoFeed(onTrade) {
  const rows = document.getElementById("rows");
  const pause = document.getElementById("pause");
  const status = document.getElementById("feed-status");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const assets = [
    { id: "luma", name: "Afterglow", cap: 19.2 },
    { id: "drift", name: "Snowdrift", cap: 12.8 },
    { id: "astra", name: "Astral Picnic", cap: 3.4 },
    { id: "miso", name: "Sunset Cat", cap: 5.2 },
    { id: "tide", name: "Jelly Tide", cap: 7.6 },
    { id: "nova", name: "Supernova", cap: 10.1 },
    { id: "sprig", name: "Sprout Club", cap: 6.3 }
  ];
  const traders = [
    { wallet: "Orbit", emoji: "🪐", amount: 0.6 },
    { wallet: "Skyfox", emoji: "🦊", amount: 1.25 },
    { wallet: "Sundae", emoji: "🍧", amount: 2.4 },
    { wallet: "Pixel", emoji: "👾", amount: 0.85 },
    { wallet: "Scout", emoji: "🦉", amount: 1.8 }
  ];
  const cards = [];
  let generation = 0, asset = 0, step = 0, countdown = 4;
  let paused = reduced.matches, inView = true, timer, awaitingPreview = false;
  let selected, traderOffset = 0;

  function mark(card, kind, flip = false) {
    const { badge, row, token, quote } = card;
    badge.dataset.apfxMark = kind;
    const pair = kind === "vamp" ? [{ symbol: "SOL" }, { symbol: quote }] : null;
    badge.toggleAttribute("data-apfx-pair", Boolean(pair));
    PulseQuotes.render(badge.lastElementChild, "sol", pair);
    const description = PulseSettings.cardText("en", pair ? "repeat" : kind) +
      (pair ? " · SOL → " + quote : "");
    row.querySelector(".thumb").title = description;
    row.setAttribute("aria-label", `Try alert on ${token.id.toUpperCase()}, ${description}`);
    if (!flip || reduced.matches) return;
    const front = document.createElement("i");
    front.setAttribute("data-apfx-front", "");
    badge.firstElementChild.after(front);
    badge.setAttribute("data-apfx-flip", "");
    function finish(event) {
      if (event.animationName !== "apfx-coin-turn") return;
      badge.removeEventListener("animationend", finish);
      badge.removeEventListener("animationcancel", finish);
      badge.removeAttribute("data-apfx-flip");
      front.remove();
    }
    badge.addEventListener("animationend", finish);
    badge.addEventListener("animationcancel", finish);
  }

  // The graph, percentage and cap all follow the same simulated price.
  function drawPrice(card) {
    const { series, trend, age } = card;
    const value = series.at(-1);
    const low = Math.min(...series), range = Math.max(1, Math.max(...series) - low);
    const line = series.map((p, i) => `${6 * i},${(28 - 24 * (p - low) / range).toFixed(1)}`).join(" ");
    trend.querySelector("polyline").setAttribute("points", line);
    trend.querySelector("polygon").setAttribute("points", `0,32 ${line} 102,32`);
    trend.classList.toggle("falling", value < 0);
    trend.querySelector("small").textContent = (value < 0 ? "−" : "+") + Math.abs(value).toFixed(1) + "%";
    card.time.textContent = age + "s";
    card.cap.textContent = "MC $" + (card.base * (1 + value / 100)).toFixed(2) + "K";
  }

  function launch(age, repeat, change, initial = false) {
    const parent = repeat ? cards[0] : null;
    if (parent) mark(parent, "original", !initial);
    const token = parent ? parent.token : assets[asset++ % assets.length];
    const seed = ++generation;
    const quote = !parent ? "SOL" : seed % 2 ? "USDC" : "WBTC";
    const row = document.createElement("button");
    row.type = "button";
    row.className = "token";
    row.setAttribute("aria-pressed", "false");
    // All values interpolated here are constants from the local scene above.
    row.innerHTML = `
      <span class="thumb">
        <img width="58" height="58" src="demo/${token.id}.svg" alt="">
        <span data-apfx-mark aria-hidden="true"><i></i><span></span></span>
      </span>
      <span class="pair"><b>${token.id.toUpperCase()}</b><span>${token.name}</span>
        <small><strong></strong><span></span></small></span>
      <span class="trend">
        <svg viewBox="0 0 102 32" aria-hidden="true">
          <defs><linearGradient id="line${seed}" x2="0" y2="1">
            <stop stop-color="currentColor" stop-opacity=".32"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/>
          </linearGradient></defs>
          <polygon fill="url(#line${seed})"/>
          <polyline stroke="currentColor" stroke-width="1.8"/>
        </svg><small></small>
      </span>`;
    const series = Array.from({ length: 18 }, (_, i) =>
      change * i / 17 + Math.sin(seed + i * 2.5) * 2.8 + Math.sin(i * 1.27) * 1.9);
    const card = {
      token, quote, row, seed, series, age, base: parent ? 2.1 + (seed % 4) * .8 : token.cap,
      badge: row.querySelector("[data-apfx-mark]"), trend: row.querySelector(".trend"),
      time: row.querySelector("strong"), cap: row.querySelector("small span")
    };
    drawPrice(card);
    mark(card, parent ? "vamp" : "new");
    row.addEventListener("click", () => { selected = card; onTrade(); });
    cards.unshift(card);
    rows.prepend(row);
    if (initial) return;

    const last = cards.pop().row;
    if (reduced.matches) {
      last.remove();
    } else {
      // Keep the bottom edge filled while the previous fourth card exits.
      last.classList.add("leaving");
      last.inert = true;
      const motion = { duration: 380, easing: "cubic-bezier(.2,.8,.25,1)" };
      for (const item of cards) item.row.animate(
        [{ transform: "translateY(-100%)" }, { transform: "translateY(0)" }], motion
      );
      const exit = last.animate([{ transform: "none" }, { transform: "translateY(100%)" }], motion);
      exit.onfinish = exit.oncancel = () => last.remove();
    }
  }

  function tick() {
    // Don't scroll a focused keyboard target out of reach.
    if (rows.querySelector(".token:focus-visible")) return;
    for (const card of cards) {
      const t = card.seed * 9 + ++card.age;
      card.series.shift();
      card.series.push(card.series.at(-1) + Math.sin(t * 3.8) * 2.6 + Math.cos(t * 1.2) * 1.8);
      drawPrice(card);
    }
    if (awaitingPreview || --countdown > 0) return;
    countdown = 4;
    // Two new launches and one repeat per cycle keep all three marks in view.
    const repeat = step % 3 === 0;
    launch(0, repeat, [14, -8, 24, 18, 30, -12][step % 6]);
    selected = cards[[0, 2, 1, 0, 1, 2][step % 6]];
    step++;
    onTrade(step % 2 ? "sell" : "buy");
  }

  function sync() {
    clearInterval(timer);
    if (!paused && !document.hidden && inView) timer = setInterval(tick, 1000);
    else PulseAudio.stop();
    const label = paused ? "Resume feed" : "Pause feed";
    pause.setAttribute("aria-label", label);
    pause.title = label;
    pause.querySelector("use").setAttribute("href", paused ? "#resume-icon" : "#pause-icon");
    status.textContent = paused ? "Paused" : "Simulated";
    status.parentElement.classList.toggle("paused", paused);
  }

  launch(21, false, 32, true);
  launch(13, true, -12, true);
  launch(7, false, 29, true);
  launch(2, false, 14, true);
  selected = cards[1];
  pause.addEventListener("click", () => { paused = !paused; sync(); });
  reduced.addEventListener("change", () => { paused = reduced.matches; sync(); });
  document.addEventListener("visibilitychange", sync);
  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    sync();
  }).observe(rows);
  sync();

  function ready(minimumTicks = 7) {
    awaitingPreview = false;
    // Let a late automatic effect finish before the next row moves in.
    countdown = Math.max(countdown, minimumTicks);
  }

  return {
    ready,
    select(manual, replay) {
      // Keep the target in place while a manual preview is still loading.
      // Prices and launch ages continue to advance.
      awaitingPreview = manual;
      if (replay) traderOffset = (traderOffset + 1) % traders.length;
      for (const card of cards) card.row.setAttribute("aria-pressed", String(card === selected));
      const trader = traders[(selected.seed + step + 3 + traderOffset) % traders.length];
      return { ...trader, row: selected.row, ticker: selected.token.id.toUpperCase() };
    }
  };
}
