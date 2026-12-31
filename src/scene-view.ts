// Speaker/scene grouping for drama works: every line whose first word is a
// speaker label (the same detection that colours speaker names) starts a new
// speaker turn, marked with a divider so dialogue is easy to follow.

import { storage } from "./storage";

const KEY = "greek-reader.scene-view";
let enabled = storage.getItem(KEY) === "1";

export function isSceneViewEnabled(): boolean {
  return enabled;
}

export function setSceneViewEnabled(on: boolean): void {
  enabled = on;
  storage.setItem(KEY, on ? "1" : "0");
  document.body.classList.toggle("scene-view", on);
  applySceneView();
}

export function toggleSceneView(): void {
  setSceneViewEnabled(!enabled);
}

function rowSpeaker(row: HTMLElement): string | null {
  const sp = row.querySelector<HTMLElement>(".speaker");
  if (!sp) return null;
  const name = (sp.textContent ?? "").trim();
  if (name) return name;
  const title = sp.title ?? sp.getAttribute("title") ?? "";
  return title.replace(/^speaker[^:]*:\s*/, "").trim() || null;
}

export function hasSpeakerRows(): boolean {
  return !!document.querySelector(".reader-body .speaker");
}

export function applySceneView(): void {
  document.querySelectorAll(".scene-divider").forEach((n) => n.remove());
  document.querySelectorAll(".scene-start").forEach((n) => n.classList.remove("scene-start"));
  if (!enabled) return;
  const rows = Array.from(document.querySelectorAll<HTMLElement>(".reader-body > .line, .reader-body > .prose-unit"));
  let last: string | null = null;
  let turns = 0;
  for (const row of rows) {
    const sp = rowSpeaker(row);
    if (!sp) continue;
    if (sp === last) continue;
    last = sp;
    turns += 1;
    row.classList.add("scene-start");
    const div = document.createElement("div");
    div.className = "scene-divider";
    const label = document.createElement("span");
    label.className = "scene-speaker";
    label.textContent = sp;
    const ref = document.createElement("span");
    ref.className = "scene-ref";
    ref.textContent = row.dataset.unitRef || row.dataset.ref || "";
    const note = document.createElement("span");
    note.className = "scene-note";
    note.textContent = "inferred";
    div.append(label, ref, note);
    row.parentNode?.insertBefore(div, row);
  }
  void turns;
}

export function createSceneViewToggle(): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.textContent = "Scene view";
  btn.title = "Group drama lines by who is speaking — inferred from leading speaker names (the editions ship no speaker tags)";
  const paint = (): void => {
    btn.setAttribute("aria-pressed", String(enabled));
    btn.classList.toggle("is-on", enabled);
  };
  paint();
  btn.addEventListener("click", () => {
    toggleSceneView();
    paint();
  });
  return btn;
}
