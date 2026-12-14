"use strict";

// Only the popup and panel mount editing controls. Pulse itself just receives
// the saved coordinates and uses CSS to fit the alert to each individual row.
function PulsePlacement(save) {
  const el = id => document.getElementById(id);
  const box = el("sample");
  const stage = box.parentElement;
  const tools = el("placement-tools");
  const move = el("move-alert");
  const resize = el("resize-alert");
  const reset = el("reset-placement");
  const { zoom, placement } = PulseSettings;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  let layer, scene, value, drag, frame;
  resize.setAttribute("aria-valuemin", zoom.min);
  resize.setAttribute("aria-valuemax", zoom.max);

  function geometry() {
    const area = box.getBoundingClientRect();
    const bounds = scene.getBoundingClientRect();
    const art = scene.querySelector("canvas")?.getBoundingClientRect();
    const cx = bounds.left + bounds.width / 2 - area.left;
    const cy = bounds.top + bounds.height / 2 - area.top;
    const lift = art ? bounds.top + bounds.height / 2 - art.top - art.height / 2 : 0;
    const headroom = art ? area.height * .12 + Math.max(0, (area.height - art.height) / 2) : Infinity;
    return { area, bounds, cx, cy, lift, headroom,
      roomX: Math.max(0, (area.width - bounds.width) / 2 - 6),
      roomY: Math.max(0, (area.height - bounds.height) / 2 - 3) };
  }

  function align() {
    frame = 0;
    if (!layer) return;
    const { area, bounds, cx, cy } = geometry();
    if (!area.width) return;
    const gap = layer.hasAttribute("data-apfx-illustrated") ? 31 : 23;
    const left = cx - bounds.width / 2, right = cx + bounds.width / 2;
    // At the edges place handles above or below the chip to keep its text clear.
    const spare = cy + (cy > area.height / 2 ? -1 : 1) * (bounds.height / 2 + 15);
    const pin = (node, x, y) => {
      node.style.left = clamp(x, 13, area.width - 13) + "px";
      node.style.top = clamp(y, 12, area.height - 12) + "px";
    };
    if (left < 25) pin(move, left + 8, spare);
    else pin(move, left - gap, cy - 7);
    if (right > area.width - 25) pin(resize, right - 8, spare);
    else pin(resize, right + gap, cy + 9);
  }

  function requestAlign() {
    if (!frame) frame = requestAnimationFrame(align);
  }
  const observer = new ResizeObserver(requestAlign);

  function render(next) {
    value = placement(next);
    PulseBadge.place(layer, value);
    el("zoom-label").value = value.scale + "%";
    el("zoom-out").disabled = value.scale <= zoom.min;
    el("zoom-in").disabled = value.scale >= zoom.max;
    resize.setAttribute("aria-valuenow", value.scale);
    resize.setAttribute("aria-valuetext", value.scale + "%");
    reset.disabled = !value.x && !value.y && value.scale === 100;
    stage.toggleAttribute("data-snap-x", drag?.kind === "move" && !value.x);
    stage.toggleAttribute("data-snap-y", drag?.kind === "move" && !value.y);
    requestAlign();
  }

  function commit(next) {
    if (!layer || drag) return;
    render(next);
    void save(value);
  }

  function bind(node, saved) {
    if (drag) finish(false);
    observer.disconnect();
    layer = node;
    tools.hidden = !node;
    stage.toggleAttribute("data-editable", Boolean(node));
    if (!node) {
      el("zoom-in").disabled = el("zoom-out").disabled = reset.disabled = true;
      el("zoom-label").value = saved ? saved.scale + "%" : "—";
      return;
    }
    scene = layer.querySelector(".apfx-scene");
    observer.observe(box);
    observer.observe(scene);
    render(saved);
  }

  function start(event) {
    if (!layer || drag || !event.isPrimary || event.button !== 0) return;
    const kind = event.currentTarget === resize ? "scale" : "move";
    const metrics = geometry();
    drag = { kind, id: event.pointerId, x: event.clientX, y: event.clientY, initial: value, ...metrics };
    stage.dataset.drag = kind;
    stage.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  function shift(distance, room) {
    if (Math.abs(distance) < 3 || room <= 0) return 0;
    if (room - Math.abs(distance) < 3) return Math.sign(distance);
    return distance / room;
  }

  function update(event) {
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    const { initial, area, bounds, cx, cy, lift, roomX, roomY } = drag;
    if (drag.kind === "scale") {
      // Project the drag onto the diagonal. Avoid a hair trigger in emoji-only mode.
      const length = Math.max(60, Math.hypot(bounds.width, bounds.height) / 2);
      const scale = initial.scale * (1 + (dx + dy * .5) / length);
      render({ ...initial, scale: Math.abs(scale - 100) < 2 ? 100 : scale });
    } else {
      const x = cx + dx - area.width / 2;
      const y = cy + dy - area.height / 2 - lift;
      const vertical = y < 0 ? Math.min(drag.headroom, roomY + lift) : roomY - lift;
      render({ ...initial,
        x: dx && roomX > 0 ? shift(x, roomX) : initial.x,
        y: dy && vertical > 0 ? shift(y, vertical) : initial.y });
    }
  }

  function finish(accept) {
    if (!drag) return;
    const { initial, id } = drag;
    drag = null;
    delete stage.dataset.drag;
    if (stage.hasPointerCapture(id)) stage.releasePointerCapture(id);
    const changed = initial.x !== value.x || initial.y !== value.y || initial.scale !== value.scale;
    if (changed && accept) commit(value);
    else render(initial);
  }

  for (const handle of [box, move, resize]) handle.addEventListener("pointerdown", start);
  stage.addEventListener("pointermove", update);
  stage.addEventListener("pointerup", e => {
    if (drag?.id === e.pointerId) finish(true);
  });
  for (const type of ["pointercancel", "lostpointercapture"]) {
    stage.addEventListener(type, e => { if (drag?.id === e.pointerId) finish(false); });
  }
  document.addEventListener("keydown", e => {
    if (drag && e.key === "Escape") { e.preventDefault(); finish(false); }
  });
  reset.addEventListener("click", () => commit(placement()));
  el("zoom-in").addEventListener("click", () => commit({ ...value, scale: value.scale + 5 }));
  el("zoom-out").addEventListener("click", () => commit({ ...value, scale: value.scale - 5 }));
  move.addEventListener("keydown", e => {
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!delta && e.key !== "Home") return;
    e.preventDefault();
    const step = e.shiftKey ? .25 : .05;
    commit({ ...value, x: delta ? value.x + step * delta[0] : 0, y: delta ? value.y + step * delta[1] : 0 });
  });
  resize.addEventListener("keydown", e => {
    const step = e.shiftKey ? 10 : 1;
    const scale = { ArrowLeft: value.scale - step, ArrowDown: value.scale - step,
      ArrowRight: value.scale + step, ArrowUp: value.scale + step, Home: zoom.min, End: zoom.max }[e.key];
    if (Number.isFinite(scale)) { e.preventDefault(); commit({ ...value, scale }); }
  });
  return { bind };
}
