"use strict";

// Shared by the live card and the settings preview. Idle meters do no work.
const PulseDevMeter = (() => {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const pending = new Set();
  let frame = 0;
  const lineSelector = '.flex.w-full.flex-row.items-end.justify-start';

  function node(className, text) {
    const el = document.createElement("span");
    el.className = "apfx-d-" + className;
    if (text) el.textContent = text;
    return el;
  }

  function label(value) {
    if (value >= 1000) return ">999%";
    if (value > 0 && value < 0.1) return "<0.1%";
    if (value < 100 && value > 99.9) return "99.9%";
    return Number(value.toFixed(value < 100 ? 1 : 0)) + "%";
  }

  function observe(view, nodes) {
    for (const el of view.observed) if (!nodes.has(el)) view.resize.unobserve(el);
    for (const el of nodes) if (!view.observed.has(el)) view.resize.observe(el);
    view.observed = nodes;
  }

  // Same normalized travel and margins as the editor. Keep the exit label
  // on the same anchor as the meter, including when a buy control is nearby.
  function manual(view, box) {
    const { row, placement: p } = view;
    const w = row.clientWidth, h = row.clientHeight;
    const height = view.dual ? 32 : 20;
    const scale = Math.min(p.scale / 100, (h - 6) / height);
    if (scale <= 0) return;
    const width = Math.min(188, Math.max(122, w * .32), (w - 12) / scale);
    if (width < 52) return;
    const hw = width * scale / 2, hh = height * scale / 2;
    let cx = w / 2 + p.x * Math.max(0, w / 2 - hw - 6);
    let cy = h / 2 + p.y * Math.max(0, h / 2 - hh - 3);
    const nodes = new Set([row]);
    view.line = null;
    for (const action of row.querySelectorAll("[data-pulse-row-actions],button,[role=button]")) {
      if (action.hasAttribute("data-pulse-row-actions")) nodes.add(action);
      const r = action.getBoundingClientRect();
      if (!r.width || r.width > w * .6 || r.right < box.right - 55) continue;
      nodes.add(action);
      const left = r.left - box.left - row.clientLeft - 5;
      const top = r.top - box.top - row.clientTop - 3;
      const bottom = top + r.height + 6;
      if (cx + hw <= left || cy + hh <= top || cy - hh >= bottom) continue;
      const up = top - hh, down = bottom + hh, before = left - hw;
      const canMoveLeft = before >= hw + 6;
      const vertical = up >= hh + 3 ? up : down <= h - hh - 3 ? down : null;
      if (canMoveLeft && (vertical === null || cx - before < Math.abs(cy - vertical))) cx = before;
      else if (vertical !== null) cy = vertical;
      else return;
    }
    observe(view, nodes);
    return [cx - width / 2, cy, width, false, scale];
  }

  // Only tracked rows enter the layout queue. Batch reads before writes, and
  // never measure on an ordinary balance/price update.
  function place(view) {
    const { row } = view;
    const box = row.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const p = view.placement, home = PulseSettings.devHome;
    view.manual = p && (p.x !== home.x || p.y !== home.y || p.scale !== home.scale);
    if (view.manual) return manual(view, box);
    const chef = row.querySelector(".icon-chef-hat");
    const line = chef?.closest(lineSelector) || row.querySelector(lineSelector);
    const rect = (chef || line)?.getBoundingClientRect();
    const half = view.dual ? 16 : 10;
    const center = rect?.height && rect.top > box.top + box.height * .45
      ? rect.top + rect.height / 2 : box.bottom - Math.min(26, box.height * .24);
    const y = Math.max(box.top + half + 2, Math.min(center, box.bottom - half - 2));
    const start = box.left + box.width * .425;
    let left = start;
    let right = box.right - Math.max(80, box.width * .13);
    let bottom = rect?.bottom || y + 11;
    const observed = new Set([row]);
    view.line = line || chef?.parentElement?.parentElement;
    if (line && row.contains(line)) {
      observed.add(line);
      for (const stat of line.children) {
        if (stat === view.el) continue;
        observed.add(stat);
        const r = stat.getBoundingClientRect();
        if (r.bottom > y - half && r.top < y + half && r.width) {
          left = Math.max(left, r.right + 7);
          bottom = Math.max(bottom, r.bottom);
        }
      }
    } else if (chef) {
      const chip = chef.parentElement?.parentElement;
      if (chip && chip !== row) {
        const r = chip.getBoundingClientRect();
        if (r.width < box.width * .65) {
          left = Math.max(left, r.right + 8);
          bottom = Math.max(bottom, r.bottom);
        }
        observed.add(chip);
      }
    }
    for (const action of row.querySelectorAll("[data-pulse-row-actions],button,[role=button]")) {
      const r = action.getBoundingClientRect();
      if (!r.width || r.width > box.width * .6 || r.bottom <= y - half || r.top >= y + half) continue;
      observed.add(action);
      if (r.right >= box.right - 55) right = Math.min(right, r.left - 8);
      else {
        left = Math.max(left, r.right + 7);
        bottom = Math.max(bottom, r.bottom);
      }
    }
    observe(view, observed);
    // Dense display presets can fill the audit line. Use the spare bottom
    // gutter if there is one. Never paint on top of the quick-buy button.
    const slim = right - left < (view.dual ? 52 : 82) && box.bottom - bottom >= 12 &&
      right - start >= (view.dual ? 128 : 82);
    if (slim) left = start;
    const width = Math.floor(Math.min(188, Math.max(122, box.width * .32), right - left));
    if (width < 52) return;
    return [Math.round(left - box.left), Math.round(slim ? box.height - 7 : y - box.top), width, slim];
  }

  function layout() {
    frame = 0;
    const offsets = [];
    for (const view of pending) {
      if (view.el.isConnected) offsets.push([view, place(view)]);
    }
    pending.clear();
    for (const [view, result] of offsets) {
      const key = result?.join(",") || "";
      if (view.position === key) continue;
      view.position = key;
      for (const lane of [view.dev, view.sides]) {
        if (!lane) continue;
        const { el } = lane;
        el.hidden = !result;
        if (!result) continue;
        const [x, y, width, slim, scale = 1] = result;
        const split = view.dual && slim;
        const w = split ? Math.floor(width / 2) - 1 : width;
        const dy = view.dual && !slim ? (lane === view.dev ? -8 : 8) * scale : 0;
        el.style.left = (x + (split && lane === view.sides ? w + 2 : 0)) + "px";
        el.style.top = (y + dy) + "px";
        el.style.width = w + "px";
        el.style.scale = String(scale);
        el.toggleAttribute("data-small", w < 110);
        el.toggleAttribute("data-tiny", w < 82);
        el.toggleAttribute("data-slim", slim);
      }
    }
  }

  function move(view) {
    if (!view?.row || !view.el.isConnected) return;
    pending.add(view);
    if (!frame) frame = requestAnimationFrame(layout);
  }

  function create(owner, preview) {
    const view = { owner, dev: null, sides: null, observed: new Set() };
    if (!preview) {
      view.row = owner.row;
      view.resize = new ResizeObserver(() => move(view));
      view.resize.observe(owner.row);
      view.observed.add(owner.row);
    }
    owner.meter = view;
    return view;
  }

  function addLane(view, key) {
    const el = node("meter");
    if (view.owner.testLabel) {
      el.dataset.apfxMeterTest = view.owner.testLabel;
      el.setAttribute("aria-hidden", "true");
    } else el.setAttribute("role", "status");
    const isSide = key === "sides";
    const track = node("track"), fill = node("fill"), trail = node("trail");
    const number = node("number"), sold = node("sold", isSide ? "Sides Sold" : "Dev Sold");
    track.append(trail, fill);
    el.append(node("tag", isSide ? "SIDES" : "DEV"), track, number, sold);
    el.hidden = !!view.row;
    const parent = view.owner.row;
    parent.insertBefore(el, !isSide && view.sides ? view.sides.el : null);
    return view[key] = { el, fill, trail, number, sold };
  }

  function removeLane(view, key) {
    const lane = view[key];
    if (!lane) return;
    clearTimeout(lane.timer);
    lane.beat?.cancel();
    lane.el.remove();
    view[key] = null;
  }

  function destroy(owner) {
    const view = owner.meter;
    if (!view) return;
    removeLane(view, "dev");
    removeLane(view, "sides");
    view.resize?.disconnect();
    pending.delete(view);
    owner.meter = null;
  }

  function sync(view) {
    const el = (view.dev || view.sides)?.el;
    if (!el) return destroy(view.owner);
    const dual = !!view.dev && !!view.sides;
    if (el === view.el && dual === view.dual && view.sideEl === view.sides?.el) return;
    view.el = el;
    view.sideEl = view.sides?.el;
    view.dual = dual;
    view.position = null;
    for (const lane of [view.dev, view.sides]) lane?.el.toggleAttribute("data-dual", dual);
    move(view);
  }

  function retire(view, key, ms) {
    const lane = view[key];
    lane.timer = setTimeout(() => {
      if (view.owner.meter !== view || view[key] !== lane) return;
      removeLane(view, key);
      sync(view);
    }, ms);
  }

  function updateLane(view, key, value, options, waiting = false) {
    let lane = view[key];
    if (value == null) {
      // Dev percentage and Dev Sold can arrive in different audit patches.
      if (!waiting) removeLane(view, key);
      else if (lane && !lane.timer) {
        lane.el.style.visibility = "hidden";
        retire(view, key, 1500);
      }
      return;
    }
    // A zero present on first paint (including on remount) is silent.
    if (value === 0 && !lane?.value) return;
    if (lane?.exiting && value) { removeLane(view, key); lane = null; }
    if (!lane) lane = addLane(view, key);
    if (lane.timer) {
      clearTimeout(lane.timer);
      lane.timer = 0;
      lane.el.style.visibility = "";
    }
    const { el, fill, trail, number } = lane;
    const style = options.devStyle;
    const motion = options.fullMotion || !reduced.matches;
    const prev = lane.value;
    const text = label(value);
    lane.value = value;
    if (lane.text === text && lane.style === style && lane.motion === motion) return;
    lane.style = style;
    lane.motion = motion;
    lane.text = text;
    el.setAttribute("data-apfx-" + key, style);
    el.toggleAttribute("data-still", !motion);
    el.dataset.level = value > 50 ? "high" : value > 20 ? "mid" : "low";
    number.textContent = text;
    const ratio = Math.min(value / 100, 1);
    fill.style.transform = trail.style.transform = "scaleX(" + ratio + ")";
    el.setAttribute("aria-label", value ? key.toUpperCase() + " " + text : lane.sold.textContent);
    if (value === 0) {
      lane.exiting = true;
      el.setAttribute("data-exit", "");
      retire(view, key, 1800);
    } else if (motion && prev != null && prev !== value && style === "pulse") {
      lane.beat?.cancel();
      lane.beat = el.animate([{ transform: "scale(1)" }, { transform: "scale(1.045)", offset: .28 },
        { transform: "scale(1)" }], { duration: 380, easing: "ease-out" });
    }
  }

  function render(owner, reading, options, preview = false) {
    if (!reading || !options.devMeter) return destroy(owner);
    const { value, sides, dev } = reading;
    let view = owner.meter;
    if (view && (view.creator !== dev || [view.dev, view.sides].some(l => l && l.el.parentNode !== owner.row))) {
      destroy(owner);
      view = null;
    }
    if (!view && !value && !sides) return;
    if (!view) view = create(owner, preview);
    view.creator = dev;
    const next = options.devPlacement;
    const moved = view.placement?.x !== next?.x || view.placement?.y !== next?.y || view.placement?.scale !== next?.scale;
    view.placement = next;
    updateLane(view, "dev", value, options, value === null && reading.valid);
    updateLane(view, "sides", sides, options);
    sync(view);
    if (moved && owner.meter) move(view);
  }

  // One ten-second scenario for Pulse tests, the menu and the website.
  // Sample time, not frame count, so throttled tabs cannot accumulate steps.
  const testMs = 10000;
  const samples = [[100,100], [88,97], [74,93], [71,84], [60,80], [52,72], [41,70],
    [36,65], [24,52], [19,49], [12,43], [8,38], [0,32], [0,24], [0,16], [0,7], [0,0]];
  function sample(elapsed) {
    const [value, sides] = samples[Math.min(samples.length - 1, Math.max(0, Math.floor(elapsed / 500)))];
    return { dev: "sample", value, sides };
  }

  return { render, destroy, move, sample, testMs };
})();
