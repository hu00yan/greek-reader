// Work card (T7): "About this work" collapsible panel.
// Data: public/data/work-cards/<tlg>--<workId>.json
// Cards are drafts authored for this project and marked reviewed:false until
// a human checks them; keyTerms open the lexicon drawer at that lemma.
import { fetchJSON } from "./api";
import { openLexicon } from "./lexicon";

type El = HTMLElement;
const el = (tag: string, cls?: string, text?: string): El => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

export interface WorkCardCharacter {
  name: string;
  note: string;
}
export interface WorkCardTerm {
  lemma: string;
  note: string;
}
export interface WorkCard {
  summary: string;
  date: string;
  occasion: string;
  genre: string;
  setting: string;
  characters: WorkCardCharacter[];
  keyTerms: WorkCardTerm[];
  sources: string[];
  reviewed: boolean;
}

export async function loadWorkCard(tlg: string, workId: string): Promise<WorkCard | null> {
  try {
    const card = await fetchJSON<WorkCard>(`data/work-cards/${tlg}--${workId}.json`);
    if (!card || typeof card.summary !== "string" || !Array.isArray(card.sources) ||
        !card.sources.length) return null;
    return card;
  } catch {
    return null;
  }
}

export function renderWorkCard(card: WorkCard): El {
  const details = el("details", "work-card");
  const summary = el("summary", "work-card-summary", "About this work");
  if (!card.reviewed) {
    const badge = el("span", "work-card-draft", "editorial prose · facts checked");
    badge.title = "Catalog URN, key-term corpus attestation + gloss lookup, and character attestation (translation or Greek) are auto-checked by pipeline/test_workcards.py; summary prose is editorial.";
    summary.appendChild(badge);
  }
  details.appendChild(summary);
  const body = el("div", "work-card-body");
  body.appendChild(el("p", "work-card-text", card.summary));

  const meta = el("dl", "work-card-meta");
  const row = (label: string, value: string): void => {
    if (!value) return;
    meta.appendChild(el("dt", undefined, label));
    meta.appendChild(el("dd", undefined, value));
  };
  row("Date", card.date);
  row("Occasion", card.occasion);
  row("Genre", card.genre);
  row("Setting", card.setting);
  if (meta.childElementCount) body.appendChild(meta);

  if (card.characters?.length) {
    body.appendChild(el("h3", undefined, "Characters"));
    const ul = el("ul", "work-card-list");
    for (const c of card.characters) {
      const li = el("li");
      li.appendChild(el("strong", undefined, c.name));
      li.appendChild(document.createTextNode(` — ${c.note}`));
      ul.appendChild(li);
    }
    body.appendChild(ul);
  }
  if (card.keyTerms?.length) {
    body.appendChild(el("h3", undefined, "Key terms"));
    const ul = el("ul", "work-card-list work-card-terms");
    for (const t of card.keyTerms) {
      const li = el("li");
      const b = el("button", "term-btn", t.lemma) as HTMLButtonElement;
      b.type = "button";
      b.lang = "grc";
      b.title = `Open ${t.lemma} in the lexicon`;
      b.addEventListener("click", () => openLexicon(t.lemma));
      li.appendChild(b);
      li.appendChild(document.createTextNode(` — ${t.note}`));
      ul.appendChild(li);
    }
    body.appendChild(ul);
  }
  if (card.sources?.length) {
    body.appendChild(el("h3", undefined, "Sources"));
    const ul = el("ul", "work-card-sources");
    for (const s of card.sources) {
      const li = el("li", undefined, s);
      ul.appendChild(li);
    }
    body.appendChild(ul);
  }
  details.appendChild(body);
  return details;
}
