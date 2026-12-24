"use strict";

const PulseQuotes = (() => {
  // Axiom often hides the native quote chip. Provide small, local vector marks
  // for common pairs. At no point do we fetch a URL obtained from a card.
  const native = new Map();
  const vectors = new Map();
  const rendered = new WeakMap();
  const cacheLimit = 256;
  const size = 32;

  function tile() {
    const node = document.createElement("canvas");
    node.width = node.height = size;
    return node;
  }

  function paint(symbol) {
    const node = tile();
    const ctx = node.getContext("2d");
    function fill(color, path) {
      ctx.fillStyle = color;
      if (path) ctx.fill(new Path2D(path), "evenodd");
      else ctx.fillRect(0, 0, size, size);
    }
    const white = "#fff";
    switch (symbol) {
      case "SOL": {
        fill("#070914");
        const g = ctx.createLinearGradient(13, 5, 19, 27);
        g.addColorStop(0, "#19ffbd");
        g.addColorStop(.52, "#41bcff");
        g.addColorStop(1, "#b550ff");
        fill(g, "M8 6h20l-4 5H4z M4 13.5h20l4 5H8z M8 21h20l-4 5H4z");
        break;
      }
      case "BTC":
      case "CBBTC":
      case "WBTC":
        fill(symbol === "CBBTC" ? "#1755fc" : "#ff941b");
        ctx.translate(16, 16);
        ctx.rotate(.21);
        fill(white, "M-8 -9h4v-3h2v3h3v-3h2v3C9 -9 10 -3 6 -1C12 1 10 9 3 9v3H1V9h-3v3h-2V9h-4V6h2V-6h-2z M-2 -6v4h3C6 -2 6 -6 1 -6z M-2 1v5h3C7 6 7 1 1 1z");
        break;
      case "ETH":
        fill("#536cdd");
        fill(white, "M16 2L7 17L16 21L25 17z M7 19L16 30L25 19L16 24z");
        fill("#b0bcff", "M16 2V21L25 17z M16 24V30L25 19z");
        break;
      case "USDT":
        fill("#21ab88");
        fill(white, "M6 6h20v5h-8v3c13 0 13 5 0 5v8h-4v-8c-13 0-13-5 0-5v-3H6z M14 15c-10 .3-10 3 2 3s12-2.7 2-3v2h-4z");
        break;
      case "USDC":
      case "USD1":
      case "USDG":
        fill(symbol === "USDC" ? "#237adf" : symbol === "USD1" ? "#c69833" : "#108063");
        fill(white, "M11 4a13 13 0 0 0 0 24v-3a10 10 0 0 1 0-18z M21 4a13 13 0 0 1 0 24v-3a10 10 0 0 0 0-18z M15 5h2v3q4 0 5 5h-3q-1-3-4-2c-4 1-3 3 2 4c8 2 6 9 0 9v3h-2v-3q-5 0-6-5h3q1 3 5 2c4-1 3-3-2-4c-8-2-6-9 0-9z");
        break;
      default:
        // A neutral coin stands in for an unavailable image, never a made-up
        // currency logo or a ticker that could wrap across the artwork.
        fill("#363f56");
        fill("#b9c3db", "M16 4a12 12 0 1 0 .01 0M16 7a9 9 0 1 0 .01 0 M16 11l5 5-5 5-5-5z");
        node.dataset.placeholder = "";
    }
    return node;
  }

  function key(chain, mint, symbol) {
    return chain + ":" + (mint || symbol);
  }

  function remember(chain, mint, symbol, image) {
    if (!symbol || !image?.complete || !image.naturalWidth || !image.naturalHeight) return false;
    const id = key(chain, mint, symbol);
    const src = image.currentSrc || image.src;
    const old = native.get(id);
    if (!src || old?.src === src) return false;
    // Keep only a tiny rendered copy. Cross-origin images can be drawn without
    // extracting their pixels. The cache stays in this tab across SPA navigation.
    const node = tile();
    try {
      const ctx = node.getContext("2d");
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(image, 0, 0, size, size);
    } catch { return false; }
    native.delete(id);
    native.set(id, { node, src });
    if (native.size > cacheLimit) native.delete(native.keys().next().value);
    return true;
  }

  function source(chain, quote) {
    const icon = native.get(key(chain, quote.mint, quote.symbol));
    if (icon) return icon.node;
    const id = ["SOL", "BTC", "WBTC", "CBBTC", "ETH", "USDT", "USDC", "USD1", "USDG"].includes(quote.symbol)
      ? quote.symbol : "?";
    if (!vectors.has(id)) vectors.set(id, paint(id));
    return vectors.get(id);
  }

  function coin(icon, symbol) {
    const node = tile();
    node.dataset.apfxCoin = symbol;
    node.toggleAttribute("data-placeholder", icon.hasAttribute("data-placeholder"));
    node.getContext("2d").drawImage(icon, 0, 0);
    return node;
  }

  function render(holder, chain, pair) {
    if (!pair) {
      if (holder.childElementCount) holder.replaceChildren();
      rendered.delete(holder);
      return;
    }
    const [from, to] = pair;
    const a = source(chain, from), b = source(chain, to);
    const last = rendered.get(holder);
    if (last?.a === a && last.b === b && last.from === from.symbol && last.to === to.symbol) return;
    const arrow = document.createElement("span");
    arrow.setAttribute("data-apfx-arrow", "");
    holder.replaceChildren(coin(a, from.symbol), arrow, coin(b, to.symbol));
    rendered.set(holder, { a, b, from: from.symbol, to: to.symbol });
  }

  return { remember, render };
})();
