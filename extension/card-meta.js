// MAIN world. Only the public display props of the requested Pulse card are read.
// React passes the complete text here even when Pulse shortens it on screen.
(() => {
  "use strict";
  const rowSelector = "[data-pulse-token-address]";
  let propsKey;

  function displayProps(node) {
    if (!propsKey || !Object.hasOwn(node, propsKey)) {
      propsKey = Object.keys(node).find(key => key.startsWith("__reactProps$"));
    }
    return propsKey && node[propsKey];
  }

  function stamp(value) {
    if (value instanceof Date) return value.getTime();
    if (typeof value === "number") return value < 1e11 ? value * 1000 : value;
    if (typeof value === "string" && value.length < 48) {
      const clean = value.replace(/^"|"$/g, "");
      return /^\d{10,13}$/.test(clean) ? stamp(Number(clean)) : Date.parse(clean);
    }
    return null;
  }

  function describe(row) {
    const address = row.getAttribute("data-pulse-token-address");
    const root = displayProps(row);
    if (!root || root["data-pulse-token-address"] !== address) return;
    const data = {};
    // Follow rendered JSX children only, never component state or the application store.
    let remaining = 192;
    function visit(element, depth) {
      if (!element || depth > 22 || --remaining < 0) return;
      if (Array.isArray(element)) {
        for (const child of element) {
          if (remaining <= 0) break;
          visit(child, depth + 1);
        }
        return;
      }
      const p = element.props;
      if (!p || (p.tokenAddress && p.tokenAddress !== address)) return;
      if (p.tokenAddress === address) {
        if (typeof p.tokenTicker === "string") data.ticker ||= p.tokenTicker.slice(0, 100);
        if (typeof p.tokenName === "string") data.name ||= p.tokenName.slice(0, 200);
        if (typeof p.twitter === "string") data.twitter ||= p.twitter.trim().slice(0, 512);
        if (typeof p.chain === "string") data.chain ||= p.chain.slice(0, 20);
      }
      const quote = p.quoteTokenTicker || p.quoteTokenSymbol || p.quoteToken?.symbol;
      const mint = p.quoteTokenAddress || p.quoteMint || p.quoteToken?.address;
      const logo = p.quoteTokenImage || p.quoteToken?.image;
      if (typeof quote === "string") data.quote ||= quote.trim().slice(0, 32);
      if (typeof mint === "string") data.mint ||= mint.trim().slice(0, 64);
      if (typeof logo === "string" && logo.length <= 384) data.logo ||= logo.trim();
      if (typeof p.quoteToken === "string") data.currency ||= p.quoteToken.slice(0, 32);
      data.created ||= stamp(p.protocolDetails?.tokenCreatedAt) || stamp(p.extra?.tokenCreatedAt);
      data.originalPair ||= stamp(p.extra?.originalPairCreatedAt);
      data.pairTime ||= stamp(p.createdAt);
      if (p.showTimestampTooltip || p.solV2CreationInfo !== undefined) data.ageDate ||= stamp(p.date);
      visit(p.children, depth + 1);
    }
    visit(root.children, 0);
    // The quote chip can be rendered by a separate React component after the
    // container has already mounted. Read only the chip's own display data.
    if (!data.quote) {
      const chip = row.querySelector('[data-settings-target~="quoteChip"], [data-quote-chip]');
      if (chip) {
        remaining = 30;
        visit({ props: displayProps(chip) }, 0);
        const details = displayProps(chip)?.children?.props?.tokenDetails;
        if (typeof details?.symbol === "string") data.quote ||= details.symbol.slice(0, 32);
        if (typeof details?.address === "string") data.mint ||= details.address.slice(0, 64);
      }
    }
    return data;
  }

  // When the UI rounds both $20,999 and $21,001 to $21K, use the number
  // supplied to MetricDisplay. The surrounding volume metric has a different key.
  function exactCap(label, row) {
    for (let node = label, i = 0; node && node !== row && i < 9; node = node.parentElement, i++) {
      const children = displayProps(node)?.children;
      if (!children) continue;
      for (const child of Array.isArray(children) ? children : [children]) {
        const p = child?.props;
        if (p?.metric === "marketCap" && !p.unpricedQuoteTicker && Number.isFinite(p.value)) return p.value;
      }
    }
  }

  document.addEventListener("pulse-signals:card-read", event => {
    if (!(event.target instanceof Element) || !/\/pulse\/?$/i.test(location.pathname)) return;
    const row = event.target.closest(rowSelector);
    if (!row || !row.closest('[data-perf-id^="pulse-"]')) return;
    const value = event.target === row ? describe(row) : exactCap(event.target, row);
    if (value != null) event.target.dispatchEvent(new CustomEvent("pulse-signals:card-info", {
      detail: JSON.stringify(value)
    }));
  }, true);
})();
