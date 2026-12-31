// Reader appearance settings: Greek font family, line height, page width.
// Persisted in localStorage and applied as CSS custom properties on <html>.

import { storage } from "./storage";

const FONT_KEY = "greek-reader.prefs.reader-font";
const LINE_KEY = "greek-reader.prefs.greek-line-height";
const WIDTH_KEY = "greek-reader.prefs.reader-width";

export const FONT_CHOICES: Array<{ id: string; label: string; stack: string; note: string }> = [
  {
    id: "gentium",
    label: "Gentium Plus",
    stack: "'Gentium Plus', 'GFS Didot', Georgia, 'Times New Roman', serif",
    note: "Default — designed for Greek with full polytonic support",
  },
  {
    id: "georgia",
    label: "Georgia / serif",
    stack: "Georgia, 'Times New Roman', serif",
    note: "System serif fallback",
  },
  {
    id: "athena",
    label: "New Athena Unicode",
    stack: "'New Athena Unicode', 'Gentium Plus', Georgia, serif",
    note: "Uses New Athena Unicode if installed on this device",
  },
  {
    id: "noto",
    label: "Noto Serif Greek",
    stack: "'Noto Serif Greek', 'Noto Serif', 'Gentium Plus', Georgia, serif",
    note: "Uses Noto Serif Greek if installed on this device",
  },
];

function apply(): void {
  const fontId = storage.getItem(FONT_KEY) ?? "gentium";
  const font = FONT_CHOICES.find((f) => f.id === fontId) ?? FONT_CHOICES[0];
  const root = document.documentElement;
  root.style.setProperty("--font-read", font.stack);
  const lh = parseFloat(storage.getItem(LINE_KEY) ?? "");
  if (Number.isFinite(lh)) root.style.setProperty("--greek-line-height", lh.toFixed(2));
  const w = parseInt(storage.getItem(WIDTH_KEY) ?? "", 10);
  if (Number.isFinite(w)) root.style.setProperty("--reader-width", `${Math.min(1600, Math.max(860, w))}px`);
}

let applied = false;
export function ensureAppearance(): void {
  if (applied) return;
  applied = true;
  apply();
}
ensureAppearance();

function rowWrap(label: string): { row: HTMLElement; labelEl: HTMLElement; controlHost: HTMLElement } {
  const row = document.createElement("label");
  row.className = "appearance-row";
  const labelEl = document.createElement("span");
  labelEl.className = "appearance-name";
  labelEl.textContent = label;
  const controlHost = document.createElement("span");
  controlHost.className = "appearance-control";
  row.append(labelEl, controlHost);
  return { row, labelEl, controlHost };
}

export function readerAppearanceControls(): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "appearance-controls";

  // Greek font
  const fontRow = rowWrap("Greek font");
  const fontSel = document.createElement("select");
  fontSel.className = "appearance-font";
  fontSel.setAttribute("aria-label", "Greek font");
  for (const f of FONT_CHOICES) {
    const o = document.createElement("option");
    o.value = f.id;
    o.textContent = f.label;
    o.title = f.note;
    fontSel.appendChild(o);
  }
  fontSel.value = storage.getItem(FONT_KEY) ?? "gentium";
  fontSel.addEventListener("change", () => {
    storage.setItem(FONT_KEY, fontSel.value);
    apply();
  });
  fontRow.controlHost.appendChild(fontSel);
  wrap.appendChild(fontRow.row);

  // line height slider
  const lhRow = rowWrap("Line height");
  const lhInput = document.createElement("input");
  lhInput.type = "range";
  lhInput.className = "appearance-range";
  lhInput.min = "1.15";
  lhInput.max = "2.2";
  lhInput.step = "0.05";
  lhInput.setAttribute("aria-label", "Greek line height");
  lhInput.value = storage.getItem(LINE_KEY) ?? "1.35";
  lhInput.addEventListener("input", () => {
    storage.setItem(LINE_KEY, lhInput.value);
    apply();
  });
  lhRow.controlHost.appendChild(lhInput);
  wrap.appendChild(lhRow.row);

  // page width slider
  const wRow = rowWrap("Page width");
  const wInput = document.createElement("input");
  wInput.type = "range";
  wInput.className = "appearance-range";
  wInput.min = "860";
  wInput.max = "1600";
  wInput.step = "20";
  wInput.setAttribute("aria-label", "Reader page width");
  wInput.value = storage.getItem(WIDTH_KEY) ?? "1200";
  wInput.addEventListener("input", () => {
    storage.setItem(WIDTH_KEY, wInput.value);
    apply();
  });
  wRow.controlHost.appendChild(wInput);
  wrap.appendChild(wRow.row);

  return wrap;
}
