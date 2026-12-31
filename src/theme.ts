// Three-state theme (Auto/Light/Dark). Auto follows prefers-color-scheme.
// Choice persists in localStorage ("greek-reader.theme"); applied via
// [data-theme] on <html> so only colors change — no layout shift.

import { storage } from "./storage";
export type ThemeChoice = "auto" | "light" | "dark" | "parchment" | "sage";
const KEY = "greek-reader.theme";

const mq = window.matchMedia("(prefers-color-scheme: dark)");

function choice(): ThemeChoice {
  const v = storage.getItem(KEY);
  return v === "light" || v === "dark" || v === "parchment" || v === "sage" ? v : "auto";
}

/** Resolve the effective theme and reflect it on the document. */
function apply(): void {
  const c = choice();
  if (c === "parchment" || c === "sage") {
    document.documentElement.dataset.theme = c;
    return;
  }
  const dark = c === "dark" || (c === "auto" && mq.matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

export function setTheme(c: ThemeChoice): void {
  storage.setItem(KEY, c);
  apply();
}

// keep Auto live if the OS flips while the page is open
mq.addEventListener?.("change", () => {
  if (choice() === "auto") apply();
});

// apply persisted choice immediately at module load
apply();

/** Segmented Auto/Light/Dark control for headers. */
export function themeControl(): HTMLElement {
  const wrap = document.createElement("span");
  wrap.className = "theme-ctl";
  wrap.setAttribute("role", "group");
  wrap.setAttribute("aria-label", "Color theme");
  const mk = (label: string, value: ThemeChoice) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.setAttribute("aria-pressed", String(choice() === value));
    b.addEventListener("click", () => {
      setTheme(value);
      for (const btn of Array.from(wrap.children)) {
        (btn as HTMLElement).setAttribute(
          "aria-pressed",
          String(btn === b),
        );
      }
    });
    return b;
  };
  wrap.appendChild(mk("Auto", "auto"));
  wrap.appendChild(mk("Light", "light"));
  wrap.appendChild(mk("Dark", "dark"));
  wrap.appendChild(mk("Parchment", "parchment"));
  wrap.appendChild(mk("Sage", "sage"));
  return wrap;
}
