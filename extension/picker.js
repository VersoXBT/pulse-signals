"use strict";

// Keep the localized selects as the source of truth. Browsing never changes
// their values or writes a preference until a click or Enter confirms it.
function PulsePicker({ t, audition, restore }) {
  const el = id => document.getElementById(id);
  const library = el("library");
  const list = el("preset-list");
  let source = null;
  let options = [];
  let cursor = null;
  let timer = 0;
  let hovered = null;
  let armed = false;
  let ticket = 0;

  function sync(id) {
    const label = el(id).selectedOptions[0]?.text ?? "";
    el(id + "-value").textContent = label;
    el(id + "-button").title = label;
  }

  function cancelPreview(leaving = true) {
    clearTimeout(timer);
    ++ticket;
    if (hovered) {
      hovered.removeAttribute("data-preview");
      hovered = null;
      if (leaving || source.id !== "effect") restore(source.id);
      el("library-hint").textContent = t("hoverHint");
    }
  }

  function move(row, preview, scroll = false) {
    if (!row) return;
    if (cursor !== row) {
      cursor?.removeAttribute("data-cursor");
      cursor = row;
      list.setAttribute("aria-activedescendant", row.id);
    }
    if (scroll) row.scrollIntoView({ block: "nearest" });
    if (!preview || hovered === row) return;
    cancelPreview(false);
    hovered = row;
    row.setAttribute("data-cursor", "");
    const current = ticket;
    const id = source.id;
    timer = setTimeout(async () => {
      row.setAttribute("data-preview", "");
      try {
        await audition(id, row.dataset.value);
      } catch {
        if (ticket === current) el("library-hint").textContent = t(id === "effect" ? "noArt" : "playbackError");
      }
    }, id === "effect" ? 75 : 125);
  }

  function close(focus = false) {
    if (!source) return;
    const opener = el(source.id + "-button");
    cancelPreview();
    PulseAudio.stop();
    source = cursor = null;
    options = [];
    list.removeAttribute("aria-activedescendant");
    list.replaceChildren();
    library.hidden = true;
    el("trade-settings").hidden = false;
    opener.setAttribute("aria-expanded", "false");
    if (focus) opener.focus({ preventScroll: true });
  }

  function choose(row) {
    if (!source || !row) return;
    const select = source;
    const value = row.dataset.value;
    close(true);
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function open(id) {
    close();
    PulseAudio.stop();
    source = el(id);
    armed = false;
    el(id + "-button").setAttribute("aria-expanded", "true");
    el("library-title").textContent = el(id === "effect" ? "effect-title" : "sound-title").textContent;
    library.dataset.kind = id;
    const fragment = document.createDocumentFragment();
    let previous;
    for (const option of source.options) {
      const group = option.parentElement;
      if (group !== previous) {
        const heading = document.createElement("div");
        heading.className = "preset-group";
        heading.textContent = group.label || t("customGroup");
        fragment.append(heading);
        previous = group;
      }
      const row = document.createElement("div");
      row.id = "preset-" + option.value;
      row.dataset.value = option.value;
      row.setAttribute("role", "option");
      row.setAttribute("aria-selected", String(option.selected));
      const name = document.createElement("span");
      name.textContent = option.text;
      row.append(name);
      row.title = option.text;
      options.push(row);
      fragment.append(row);
    }
    list.replaceChildren(fragment);
    el("trade-settings").hidden = true;
    library.hidden = false;
    list.focus({ preventScroll: true });
    const selected = options[source.selectedIndex] || options[0];
    move(selected, false);
    list.scrollTop = Math.max(0, selected.offsetTop - list.clientHeight / 2);
    el("sample").scrollIntoView({ block: "nearest" });
  }

  for (const id of ["effect", "sound-preset"]) {
    const button = el(id + "-button");
    button.addEventListener("click", () => open(id));
    button.addEventListener("keydown", event => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        open(id);
      }
    });
  }

  // Opening the browser puts rows underneath the mouse. Wait for intentional
  // movement before playing the first one, and debounce quick passes/scrolls.
  function point(event) {
    if (event.pointerType === "touch") return;
    if (event.type === "pointermove") armed = true;
    if (!armed) return;
    const row = event.target.closest('[role="option"]');
    if (row) move(row, true);
    else if (hovered) {
      cursor.removeAttribute("data-cursor");
      cancelPreview();
    }
  }
  list.addEventListener("pointerover", point);
  list.addEventListener("pointermove", point);
  list.addEventListener("wheel", () => { armed = true; }, { passive: true });
  list.addEventListener("pointerleave", () => {
    cursor?.removeAttribute("data-cursor");
    cancelPreview();
  });
  list.addEventListener("click", event => choose(event.target.closest('[role="option"]')));
  list.addEventListener("keydown", event => {
    const index = options.indexOf(cursor);
    const vertical = direction => {
      const adjacent = options[index + direction];
      if (!adjacent) return index;
      const across = options[index + direction * 2];
      // Groups with an odd number of items end in a single left cell.
      if (!across || (adjacent.offsetTop !== cursor.offsetTop && adjacent.offsetLeft === cursor.offsetLeft)) {
        return index + direction;
      }
      if (adjacent.offsetTop !== cursor.offsetTop && across.offsetTop !== adjacent.offsetTop) return index + direction;
      return index + direction * 2;
    };
    const next = {
      ArrowLeft: index - 1, ArrowRight: index + 1,
      ArrowUp: vertical(-1), ArrowDown: vertical(1),
      Home: 0, End: options.length - 1
    };
    if (Object.hasOwn(next, event.key)) {
      event.preventDefault();
      armed = false;
      move(options[Math.min(options.length - 1, Math.max(0, next[event.key]))], true, true);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      choose(cursor);
    }
  });
  el("library-close").addEventListener("click", () => close(true));
  document.addEventListener("keydown", event => {
    if (source && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    }
  });
  function dismiss(event) {
    if (source && !library.contains(event.target)) close();
  }
  document.addEventListener("pointerdown", dismiss, true);
  document.addEventListener("focusin", dismiss);
  window.addEventListener("blur", () => close());
  return { close, sync };
}
