"use strict";

// Native option popups do not expose pointer hover in Chromium. Keep the
// select as the form value and enhance it with a keyboard-friendly listbox.
function demoPicker(select, actions) {
  const host = select.parentElement;
  const id = select.id;
  const trigger = document.createElement("button");
  const list = document.createElement("div");
  const sound = id === "cue";
  const title = sound ? "Sound" : "Animation";
  const label = document.querySelector('label[for="' + id + '"]');
  trigger.id = id + "-button";
  trigger.type = "button";
  trigger.className = "pick-button";
  trigger.setAttribute("role","combobox");
  trigger.setAttribute("aria-haspopup","listbox");
  trigger.setAttribute("aria-expanded","false");
  trigger.setAttribute("aria-controls", id + "-list");
  label.htmlFor = trigger.id;
  select.tabIndex = -1;
  select.setAttribute("aria-hidden","true");
  host.classList.add("enhanced");
  host.insertBefore(trigger, host.querySelector("svg"));
  list.id = id + "-list";
  list.className = "option-list";
  list.hidden = true;
  list.role = "listbox";
  list.setAttribute("aria-label", title);
  document.body.append(list);
  let index, options, timer, trial, lastType = "", clearType;
  function sync() {
    trigger.textContent = select.selectedOptions[0]?.text ?? "";
    trigger.setAttribute("aria-label", title + ", " + trigger.textContent);
  }
  function position() {
    if (list.hidden) return;
    const r = trigger.getBoundingClientRect();
    const w = Math.min(innerWidth - 16, Math.max(212,r.width));
    const left = Math.max(8,Math.min(r.right - w,innerWidth - w - 8));
    list.style.width = w + "px";
    list.style.left = left + "px";
    const above = r.top - 11;
    const below = innerHeight - r.bottom - 11;
    const useAbove = below < list.scrollHeight + 2 && above > below;
    list.style.maxHeight = Math.max(100,Math.min(440,useAbove ? above : below)) + "px";
    list.style.top = (useAbove ? r.top - list.offsetHeight - 5 : r.bottom + 5) + "px";
  }
  function close(save = false) {
    if (list.hidden) return;
    list.hidden = true;
    clearTimeout(timer);
    clearTimeout(clearType);
    lastType = "";
    trigger.setAttribute("aria-expanded","false");
    trigger.removeAttribute("aria-activedescendant");
    actions.close(!save && trial !== undefined);
    trial = undefined;
  }
  function commit(i) {
    close(true);
    select.selectedIndex = i;
    select.dispatchEvent(new CustomEvent("change", { bubbles: true, detail: { picker: true } }));
    trigger.focus({ preventScroll: true });
  }
  function move(i, preview, key = false) {
    clearTimeout(timer);
    if (index !== undefined) options[index]?.classList.remove("active");
    index = i;
    const option = options[i];
    option.classList.add("active");
    trigger.setAttribute("aria-activedescendant", option.id);
    if (key) option.scrollIntoView({block:"nearest"});
    if (!preview) return;
    if (sound) actions.silence();
    timer = setTimeout(() => {
      if (list.hidden || i !== index) return;
      trial = select.options[i].value;
      actions.preview(trial);
    }, sound ? 70 : 38);
  }
  function open() {
    if (!list.hidden) return;
    actions.open();
    const items = [];
    options = Array.from(select.options,(entry,i) => {
      if (entry.parentElement.tagName === "OPTGROUP" && !entry.previousElementSibling) {
        const group = document.createElement("div");
        group.className = "opt-heading";
        group.textContent = entry.parentElement.label;
        items.push(group);
      }
      const item = document.createElement("div");
      item.role = "option";
      item.id = id + "-opt-" + entry.value;
      item.dataset.value = entry.value;
      item.setAttribute("aria-selected", String(entry.selected));
      const text = document.createElement("span");
      text.textContent = entry.text;
      item.append(text);
      item.onpointerenter = e => { if (e.pointerType !== "touch") move(i,true); };
      item.onclick = () => commit(i);
      items.push(item);
      return item;
    });
    list.replaceChildren(...items);
    list.hidden = false;
    trigger.setAttribute("aria-expanded","true");
    position();
    move(select.selectedIndex,false,true);
  }
  trigger.onclick = () => list.hidden ? open() : close();
  trigger.onkeydown = e => {
    if (e.key === "Escape" || e.key === "Tab") {
      if (!list.hidden && e.key === "Escape") e.preventDefault();
      close(); return;
    }
    if (["Enter"," "].includes(e.key)) {
      e.preventDefault();
      if (list.hidden) open(); else commit(index);
      return;
    }
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (["Home", "End", "ArrowDown", "ArrowUp"].includes(e.key)) {
      e.preventDefault();
      open();
      move(e.key === "Home" ? 0 : e.key === "End" ? options.length-1 :
        (index + options.length + (e.key === "ArrowDown" ? 1 : -1)) % options.length,true,true);
    } else if (e.key.length === 1) {
      open();
      lastType += e.key.toLowerCase();
      clearTimeout(clearType);
      clearType = setTimeout(() => { lastType = ""; }, 600);
      const found = options.findIndex(o => o.textContent.toLowerCase().startsWith(lastType));
      if (found >= 0) move(found,true,true);
    }
  };
  list.onpointerleave = () => {
    clearTimeout(timer);
    if (sound) actions.silence();
  };
  list.onmousedown = e => e.preventDefault();
  document.addEventListener("pointerdown", e => {
    if (!list.hidden && !host.contains(e.target) && !list.contains(e.target)) close();
  },true);
  document.addEventListener("focusin", e => {
    if (!list.hidden && !host.contains(e.target) && !list.contains(e.target)) close();
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden) close(); });
  window.addEventListener("blur", () => close());
  window.addEventListener("resize", position);
  window.addEventListener("scroll", position, { passive: true });
  select.addEventListener("change", sync);
  return {sync};
}
