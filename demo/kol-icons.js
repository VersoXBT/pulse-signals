"use strict";

// Small, self-contained platform marks shared by the menu and live alerts.
// Keep the ring inside the requested size, even on pages with global SVG rules.
globalThis.PulseKolIcons = (() => {
  const marks = new Map([
    ["fomo", {
      title: "FOMO", ring: "#a5abbd", background: "#111125",
      paths: [
        ["#f0f1ff", "M23 10C23 6.9 21 5 18 5C16.3 5 14.5 5.9 13 7.2C12.1 5.8 10.7 5 9 5C6.5 5 4.2 6.6 2.6 8.7H8.1L6.3 15.3H1.3C2 17.7 3.8 19 6.1 19C8.2 19 10 18.1 11.2 16.8C12.1 18.2 13.6 19 15.3 19C19.5 19 23 14.6 23 10ZM11.7 8.7C10.4 10.6 9.7 13.1 10.4 15.3H15.1L17 8.7Z"]
      ]
    }],
    ["pump", {
      title: "Pump.fun", ring: "#53d38e", background: "#0f2926",
      paths: [
        ["#59de9c", "M8 8L3.7 12.6A5.5 5.5 0 0 0 11.8 20L16 15.4Z"],
        ["#f6fffb", "M8 8L12.2 3.5A5.5 5.5 0 0 1 20.3 10.9L16 15.5Z"]
      ]
    }],
    ["axiom", {
      title: "Axiom", ring: "#718cff", background: "#182550",
      paths: [
        ["#c6d2ff", "M12 2L16.75 10H7.25Z"],
        ["#dbe2ff", "M5.75 13H18.25L22 20H2Z"]
      ]
    }]
  ]);

  function build(source, mark) {
    const el = document.createElement("span");
    el.className = "ps-kol-platform ps-kol-platform-" + source;
    el.dataset.platform = source;
    el.title = mark.title;
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", mark.title);
    const size = "var(--ps-kol-platform-size, 14px)";
    Object.assign(el.style, {
      display: "inline-flex", flex: "none", boxSizing: "border-box", width: size, height: size,
      border: "1px solid " + mark.ring, borderRadius: "50%", background: mark.background
    });
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    Object.assign(svg.style, { display: "block", width: "100%", height: "100%", stroke: "none" });
    for (const [fill, d] of mark.paths) {
      const path = document.createElementNS(svg.namespaceURI, "path");
      path.setAttribute("fill", fill);
      path.setAttribute("fill-rule", "evenodd");
      path.setAttribute("d", d);
      svg.append(path);
    }
    el.append(svg);
    return el;
  }

  function create(source) {
    const mark = marks.get(source);
    if (!mark) return null;
    mark.template ??= build(source, mark);
    return mark.template.cloneNode(true);
  }

  // Fixed positions in the bundled KOL board, never a user's watchlist.
  // The web preview uses the same sheet without shipping the address index.
  const examples = [
    { name: "Cented", position: 23, source: "axiom" },
    { name: "Unipcs", position: 2, source: "fomo" },
    { name: "Thokani", position: 7, source: "pump" },
    { name: "Decu", position: 35, source: "axiom" },
    { name: "k4rl", position: 4, source: "fomo" },
    { name: "Crypto_Keys", position: 15, source: "pump" }
  ];
  function preview(node, index, showSource = true) {
    const entry = examples[index];
    if (!entry || !node) return;
    const runtime = (globalThis.browser ?? globalThis.chrome)?.runtime;
    const path = "presets/solana/portraits.webp";
    const sheet = runtime?.id ? runtime.getURL(path) : new URL("demo/runtime/" + path, document.baseURI).href;
    const i = entry.position - 1;
    node.style.setProperty("--apfx-portrait", 'url("' + sheet + '") ' + (i % 20) * 100 / 19 +
      "% " + Math.floor(i / 20) * 100 / 18 + "% / 2000% 1900% no-repeat");
    node.dataset.portrait = entry.position;
    if (showSource) node.append(create(entry.source));
  }
  return { create, examples, preview };
})();
