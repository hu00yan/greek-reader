#!/usr/bin/env node
// Experiential gateway smoke test for gpt-6-astra (OpenAI Chat Completions compatible).
// Base-URL + key swap only: streaming and tool-calls payload shape left as-is.
//
// Run: EXPLABS_API_KEY=... node scripts/test-experiential-astra.mjs
// If EXPLABS_API_KEY is missing, exits with setup instructions (no network call).

const BASE_URL = "https://api.experientiallabs.ai/v1";
const MODEL = "gpt-6-astra";

const key = process.env.EXPLABS_API_KEY ?? "";
if (!key) {
  console.error(
    "EXPLABS_API_KEY is not set.\n" +
    "Create one under Settings -> API keys, then:\n" +
    "  export EXPLABS_API_KEY='...'\n" +
    "  node scripts/test-experiential-astra.mjs"
  );
  process.exit(1);
}

const res = await fetch(`${BASE_URL}/chat/completions`, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    Authorization: `Bearer ${key}`,
  },
  body: JSON.stringify({
    model: MODEL,
    messages: [
      { role: "system", content: "Reply with the single word: OK" },
      { role: "user", content: "ping" },
    ],
    max_tokens: 16,
    stream: false, // streaming path unchanged; set true + parse SSE to stream
    // tools: unchanged — pass through `tools`/`tool_choice` here when needed
  }),
});

if (!res.ok) {
  const text = await res.text().catch(() => "");
  console.error(`gateway HTTP ${res.status}: ${text.slice(0, 500)}`);
  process.exit(1);
}

const data = await res.json();
const reply = data?.choices?.[0]?.message?.content ?? "";
const usage = data?.usage ?? {};
console.log(`reply: ${reply}`);
console.log(`usage: ${JSON.stringify(usage)}`);
console.log(`model: ${data?.model ?? MODEL}`);
