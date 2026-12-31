// Optional AI disambiguation / syntax / translation, outside the default
// reading path. Every call is a single explicit click; results are cached
// locally per (action, work, ref, word, text) and can be edited and undone.

import { buildPrompt, callLLM, getActiveProfile, isReady, RateLimitError } from "./llm";
import { openSettings } from "./settings";
import { storage } from "./storage";

export type AiAction = "word" | "sentence" | "syntax" | "translate";

export const AI_ACTION_LABELS: Record<AiAction, string> = {
  word: "Disambiguate word",
  sentence: "Disambiguate sentence",
  syntax: "Explain syntax",
  translate: "Translate passage",
};

export interface AiRequest {
  action: AiAction;
  workKey: string;
  ref: string;
  sentence: string;
  word?: string;
  parses?: string[];
  glosses?: string[];
  translation?: string;
}

const CACHE_KEY = "greek-reader.ai.cache.v1";
const MAX_CACHE_ENTRIES = 200;

interface CacheEntry {
  text: string;
  original: string;
  model: string;
  ts: number;
}

type Cache = Record<string, CacheEntry>;

function loadCache(): Cache {
  try {
    const raw = storage.getItem(CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" ? parsed as Cache : {};
  } catch {
    return {};
  }
}

let cache: Cache = loadCache();

function saveCache(): void {
  const entries = Object.entries(cache);
  if (entries.length > MAX_CACHE_ENTRIES) {
    entries.sort((a, b) => b[1].ts - a[1].ts);
    cache = Object.fromEntries(entries.slice(0, MAX_CACHE_ENTRIES));
  }
  try {
    storage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch { /* quota */ }
}

function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function aiCacheKey(req: AiRequest): string {
  return [
    req.action,
    req.workKey,
    req.ref,
    req.word ?? "",
    hash(req.sentence),
    req.parses?.length ? hash(req.parses.join("|")) : "",
  ].join("::");
}

function actionPrompt(req: AiRequest): { system: string; user: string } {
  const word = req.word || "(the highlighted word)";
  const parses = req.parses?.length ? req.parses.join(" ; ") : "(none)";
  const glosses = req.glosses?.length ? req.glosses.join(" ; ") : "(none)";
  const base = "You are a Greek reading assistant. Answer concisely (max 120 words) and do not invent citations.";
  if (req.action === "word") {
    return {
      system: `${base} Task: DISAMBIGUATE THIS WORD in context. State the lemma, parse and the sense that fits this line; mention the runner-up only if genuinely plausible. Word: ${word}. Line: ${req.sentence}. Candidate analyses: ${parses}. Dictionary senses: ${glosses}.`,
      user: "Disambiguate the word now.",
    };
  }
  if (req.action === "sentence") {
    return {
      system: `${base} Task: DISAMBIGUATE THIS SENTENCE. Give the likely lemma/parse for any genuinely ambiguous words and a literal English rendering. Line: ${req.sentence}.`,
      user: "Disambiguate the sentence now.",
    };
  }
  if (req.action === "syntax") {
    return {
      system: `${base} Task: EXPLAIN THE SYNTAX of this line in plain English — main verb, subjects, objects, subordinate clauses, notable particles. Line: ${req.sentence}.`,
      user: "Explain the syntax now.",
    };
  }
  return {
    system: `${base} Task: TRANSLATE this passage into clear English, keeping line breaks. Line: ${req.sentence}.`,
    user: "Translate the passage now.",
  };
}

async function fetchAi(req: AiRequest): Promise<CacheEntry> {
  const profile = getActiveProfile();
  const key = aiCacheKey(req);
  const hit = cache[key];
  if (hit) return hit;
  const prompt = req.action === "translate" && !req.word
    ? buildPrompt({
      sentence: req.sentence,
      word: req.word ?? "",
      parses: req.parses ?? [],
      glosses: req.glosses ?? [],
    })
    : actionPrompt(req);
  const text = await callLLM(prompt, { stream: false });
  const entry: CacheEntry = { text, original: text, model: profile.model || profile.name || "AI", ts: Date.now() };
  cache[key] = entry;
  saveCache();
  return entry;
}

/** Build the result block for one action and wire Edit / Undo / Copy / Clear. */
export function createAiAssistBlock(req: AiRequest): HTMLElement {
  const root = document.createElement("div");
  root.className = "ai-assist-out";

  const head = document.createElement("div");
  head.className = "ai-assist-head";
  const title = document.createElement("span");
  title.className = "ai-assist-title";
  title.textContent = `AI · ${AI_ACTION_LABELS[req.action]}`;
  const badge = document.createElement("span");
  badge.className = "ai-assist-badge";
  badge.hidden = true;
  badge.textContent = "cached";

  const editBtn = document.createElement("button");
  editBtn.type = "button";
  editBtn.className = "ai-assist-btn";
  editBtn.textContent = "✎ Edit";
  const undoBtn = document.createElement("button");
  undoBtn.type = "button";
  undoBtn.className = "ai-assist-btn";
  undoBtn.textContent = "↺ Undo";
  undoBtn.hidden = true;
  const copyBtn = document.createElement("button");
  copyBtn.type = "button";
  copyBtn.className = "ai-assist-btn";
  copyBtn.textContent = "Copy";
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "ai-assist-btn";
  closeBtn.textContent = "×";
  closeBtn.setAttribute("aria-label", "Close AI result");
  closeBtn.addEventListener("click", () => root.remove());

  head.append(title, badge, editBtn, undoBtn, copyBtn, closeBtn);

  const body = document.createElement("div");
  body.className = "ai-assist-text";
  body.setAttribute("aria-live", "polite");

  const status = document.createElement("p");
  status.className = "ai-status";

  root.append(head, body, status);

  const key = aiCacheKey(req);
  const modelName = () => getActiveProfile().model || getActiveProfile().name || "AI";

  const paint = (entry: CacheEntry | null, cached: boolean): void => {
    if (!entry) return;
    body.textContent = entry.text;
    badge.hidden = !cached;
    undoBtn.hidden = entry.text === entry.original;
  };

  const readEdit = (): CacheEntry | null => {
    const entry = cache[key];
    if (!entry) return null;
    entry.text = body.textContent ?? "";
    entry.ts = Date.now();
    saveCache();
    return entry;
  };

  editBtn.addEventListener("click", () => {
    const editing = body.getAttribute("contenteditable") === "true";
    if (editing) {
      body.setAttribute("contenteditable", "false");
      editBtn.textContent = "✎ Edit";
      const entry = readEdit();
      if (entry) paint(entry, true);
      status.textContent = "Edit saved locally.";
    } else {
      body.setAttribute("contenteditable", "true");
      body.focus();
      editBtn.textContent = "✓ Done";
      status.textContent = "Editing — your changes are saved in this browser.";
    }
  });

  undoBtn.addEventListener("click", () => {
    const entry = cache[key];
    if (!entry) return;
    entry.text = entry.original;
    entry.ts = Date.now();
    saveCache();
    paint(entry, true);
    status.textContent = "Reverted to the original AI output.";
  });

  copyBtn.addEventListener("click", () => {
    const text = body.textContent ?? "";
    void navigator.clipboard?.writeText(text).then(() => {
      status.textContent = "Copied.";
    }).catch(() => {
      status.textContent = "Copy not available.";
    });
  });

  const cached = cache[key];
  if (cached) {
    paint(cached, true);
    status.textContent = `From cache · ${cached.model}`;
    return root;
  }

  if (!isReady()) {
    body.textContent = "";
    status.textContent = "No AI provider configured. Open AI settings to add a key.";
    const openBtn = document.createElement("button");
    openBtn.type = "button";
    openBtn.className = "ai-assist-btn";
    openBtn.textContent = "AI settings";
    openBtn.addEventListener("click", () => openSettings({ hint: "Add a provider key to use AI disambiguation." }));
    head.insertBefore(openBtn, editBtn);
    editBtn.hidden = true;
    undoBtn.hidden = true;
    copyBtn.hidden = true;
    return root;
  }

  editBtn.hidden = true;
  copyBtn.hidden = true;
  status.textContent = "Thinking…";
  void fetchAi(req).then((entry) => {
    if (!root.isConnected) return;
    editBtn.hidden = false;
    copyBtn.hidden = false;
    paint(entry, false);
    status.textContent = `Done · ${entry.model} · ${modelName()}`;
  }).catch((err: unknown) => {
    if (err instanceof RateLimitError) {
      status.className = "ai-status ai-error";
      status.textContent = `Hourly AI limit reached (${err.count}/${err.cap}).`;
    } else {
      status.className = "ai-status ai-error";
      status.textContent = `Failed: ${(err as Error)?.message ?? String(err)}`;
    }
  });
  return root;
}

/** Small popover menu offering the four AI actions for one line. */
export function openAiActionMenu(
  anchor: HTMLElement,
  makeReq: (action: AiAction) => AiRequest,
  host: HTMLElement,
): void {
  document.querySelectorAll(".ai-assist-menu").forEach((n) => n.remove());
  const menu = document.createElement("div");
  menu.className = "ai-assist-menu";
  const actions: AiAction[] = ["sentence", "syntax", "translate"];
  if (makeReq("sentence").word) actions.unshift("word");
  for (const action of actions) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "ai-assist-menu-item";
    b.textContent = AI_ACTION_LABELS[action];
    b.addEventListener("click", () => {
      menu.remove();
      const old = host.querySelector(":scope > .ai-out, :scope > .ai-assist-wrap");
      if (old) old.remove();
      const wrap = document.createElement("div");
      wrap.className = "ai-out ai-assist-wrap";
      wrap.appendChild(createAiAssistBlock(makeReq(action)));
      host.appendChild(wrap);
    });
    menu.appendChild(b);
  }
  const rect = anchor.getBoundingClientRect();
  menu.style.position = "fixed";
  menu.style.top = `${Math.min(window.innerHeight - 160, rect.bottom + 4)}px`;
  menu.style.left = `${Math.max(8, Math.min(window.innerWidth - 200, rect.left))}px`;
  menu.style.zIndex = "60";
  document.body.appendChild(menu);
  const close = (ev: MouseEvent): void => {
    if (menu.contains(ev.target as Node) || anchor.contains(ev.target as Node)) return;
    menu.remove();
    document.removeEventListener("mousedown", close, true);
  };
  document.addEventListener("mousedown", close, true);
  const esc = (ev: KeyboardEvent): void => {
    if (ev.key !== "Escape") return;
    menu.remove();
    document.removeEventListener("keydown", esc);
  };
  document.addEventListener("keydown", esc);
}
