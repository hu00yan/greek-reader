// Grammar codes help modal: explains the Morpheus abbreviations shown in
// parse cards (POS, case/gender/number/tense/mood/voice/person) plus the
// dialect and stem-type codes in the x field. All DOM via textContent.
import {
  DIALECT_LEGEND,
  FEATURE_LEGEND,
  POS_LEGEND,
  STEM_LEGEND,
  termZh,
  type LegendRow,
} from "./morph-help";

function section(title: string, rows: readonly LegendRow[]): HTMLElement {
  const wrap = document.createElement("section");
  wrap.className = "code-help-section";
  const h = document.createElement("h3");
  h.textContent = title;
  wrap.appendChild(h);
  const dl = document.createElement("dl");
  dl.className = "code-help-list";
  for (const [code, meaning] of rows) {
    const row = document.createElement("div");
    row.className = "code-help-row";
    const dt = document.createElement("dt");
    dt.textContent = code;
    const dd = document.createElement("dd");
    const zh = termZh(code);
    dd.textContent = zh ? `${meaning} · ${zh}` : meaning;
    row.append(dt, dd);
    dl.appendChild(row);
  }
  wrap.appendChild(dl);
  return wrap;
}

/** Open the grammar-codes reference. `now` is an optional expansion of the
 *  currently selected word's codes, shown at the top. */
export function openGrammarHelp(now = ""): void {
  if (document.querySelector(".code-help-backdrop")) return;
  const opener = document.activeElement as HTMLElement | null;

  const backdrop = document.createElement("div");
  backdrop.className = "ai-modal-backdrop code-help-backdrop";

  const modal = document.createElement("div");
  modal.className = "ai-modal code-help-modal";
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-label", "Grammar codes");

  const head = document.createElement("div");
  head.className = "code-help-head";
  const h2 = document.createElement("h2");
  h2.textContent = "Grammar codes";
  const close = document.createElement("button");
  close.type = "button";
  close.className = "close-btn";
  close.textContent = "×";
  close.setAttribute("aria-label", "Close grammar codes");
  head.append(h2, close);
  modal.appendChild(head);

  const intro = document.createElement("p");
  intro.className = "ai-hint";
  intro.textContent =
    "Morpheus abbreviations under each word: part of speech, then " +
    "tense/mood/voice/person or case/gender/number, then dialect or " +
    "declension/conjugation stem.";
  modal.appendChild(intro);

  if (now) {
    const nowEl = document.createElement("p");
    nowEl.className = "code-help-now";
    nowEl.textContent = `This word: ${now}`;
    modal.appendChild(nowEl);
  }

  modal.appendChild(section("Parts of speech", POS_LEGEND));
  modal.appendChild(section("Features", FEATURE_LEGEND));
  modal.appendChild(section("Dialects & usage", DIALECT_LEGEND));
  modal.appendChild(section("Declensions & stems", STEM_LEGEND));

  const closeModal = (): void => {
    backdrop.remove();
    document.removeEventListener("keydown", onKey);
    opener?.focus?.();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === "Escape") closeModal();
  };
  close.addEventListener("click", closeModal);
  backdrop.addEventListener("mousedown", (e) => {
    if (e.target === backdrop) closeModal();
  });
  document.addEventListener("keydown", onKey);

  backdrop.appendChild(modal);
  document.body.appendChild(backdrop);
  close.focus();
}
