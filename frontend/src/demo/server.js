/**
 * The demo's stand-in for the backend. It keeps documents in this browser and finds the
 * passage that shares the most meaningful words with the question, counting everyday words
 * for the same thing as one ("laptop" and "device"). No model is involved.
 * The full app uses embeddings and a language model instead.
 */
import faq from "../../../backend/data/sample-docs/faq.txt?raw";
import guide from "../../../backend/data/sample-docs/guide.txt?raw";
import policy from "../../../backend/data/sample-docs/policy.txt?raw";
import remoteWork from "../../../backend/data/sample-docs/remote-work.txt?raw";
import security from "../../../backend/data/sample-docs/security.txt?raw";

const KEY = "guidely.demo.v1";
const MAX_WORDS = 120; // same chunk size as backend/services/chunker.py
const MAX_FILE_BYTES = 500_000;
const NOT_FOUND = "I could not find relevant information in the available documents.";

const SAMPLES = {
  "faq.txt": faq,
  "guide.txt": guide,
  "policy.txt": policy,
  "remote-work.txt": remoteWork,
  "security.txt": security,
};
const STOP_WORDS = new Set(
  ("a an and any are as at be been by can could did do does for from get give had has have how i if in is it its " +
    "many may me much must my of on or our shall should so tell than that the their them then there they this to " +
    "us was we were what when where which who whom why will with would you your happen happens need " +
    "ask early late soon long help please want think got take").split(" "),
);

let memory = null;

function load() {
  if (memory) return memory;
  try {
    memory = JSON.parse(localStorage.getItem(KEY));
  } catch {
    memory = null;
  }
  memory ??= { documents: { ...SAMPLES }, latencies: [] };
  return memory;
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(memory));
  } catch {
    // Private window or full storage: the demo still works until the tab closes.
  }
}

export function resetDemo() {
  memory = { documents: { ...SAMPLES }, latencies: [] };
  save();
}

const paragraphs = (text) => text.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
const wordCount = (text) => text.split(/\s+/).length;

function chunk(text) {
  const chunks = [];
  let current = [];
  let length = 0;
  for (const paragraph of paragraphs(text)) {
    const words = wordCount(paragraph);
    if (current.length && length + words > MAX_WORDS) {
      chunks.push(current.join("\n\n"));
      current = [];
      length = 0;
    }
    current.push(paragraph);
    length += words;
  }
  if (current.length) chunks.push(current.join("\n\n"));
  return chunks;
}

/** "Passwords", "password" and "password's" should count as the same word. */
function stem(word) {
  return word
    .replace(/'s?$/, "")
    .replace(/(ies)$/, "y")
    .replace(/(ing|ed|es|s)$/, (end, _, at) => (at > 3 ? "" : end))
    .replace(/e$/, "");
}

/** Words people use for the thing on the left, which is how the documents say it. */
const SAME_THING = {
  annualleave: ["annual leave", "leave request", "request leave", "my leave", "holiday", "vacation", "time off", "days off", "day off"],
  device: ["laptop", "computer", "phone", "tablet", "machine"],
  payroll: ["salary", "salaries", "wage", "payslip", "pay", "paid", "pay day"],
  "multi-factor": ["2fa", "mfa", "two-factor", "two factor", "multi factor"],
  suspicious: ["phishing", "scam", "spam", "fake", "strange"],
  incident: ["hacked", "breach", "stolen", "attack"],
  problem: ["broken", "bug", "issue", "error", "not working", "crashed", "cracked", "damaged"],
  internet: ["wifi", "wi-fi", "network", "hotspot"],
  manager: ["boss", "supervisor", "team lead"],
  tool: ["app", "software", "program"],
  communication: ["talk", "chat", "message", "call"],
  onboarding: ["induction", "orientation", "starting", "new job"],
  remote: ["from home", "cafe", "work from"],
  lock: ["screen"],
  people: ["colleague", "friend", "family", "someone", "coworker"],
};
const SYNONYMS = Object.entries(SAME_THING)
  .flatMap(([name, words]) => words.map((word) => [word, name]))
  .sort((a, b) => b[0].length - a[0].length)
  .map(([word, name]) => [new RegExp(`\\b${word}(?:e?s)?\\b`, "g"), ` ${name} `]);

const terms = (text) =>
  (SYNONYMS.reduce((all, [word, name]) => all.replace(word, name), text.toLowerCase()).match(/[a-z0-9'-]+/g) || [])
    .filter((word) => !STOP_WORDS.has(word))
    .map(stem);

/** What an answer to each kind of question usually contains. */
const EXPECTS = [
  [/^(when|how (early|soon|long|late))\b/i, /\b(before|during|after|until|at least|as soon as|\d+:\d+)\b/i],
  [/^how (many|much)\b/i, /\d/],
  [/^who\b/i, /\b(team|department|managers?|support)\b/i],
];

const isHeading = (part) => wordCount(part) <= 6 && !/[.!?:]$/.test(part);

/** A question in an FAQ belongs with the answer under it. A heading alone is not an answer. */
function passages(text) {
  const parts = paragraphs(text);
  const result = [];
  for (let i = 0; i < parts.length; i += 1) {
    if (parts[i].endsWith("?") && parts[i + 1]) {
      result.push({ match: `${parts[i]} ${parts[i + 1]}`, answer: parts[i + 1] });
      i += 1;
    } else if (!isHeading(parts[i]) || parts.length === 1) {
      result.push({ match: parts[i], answer: parts[i] });
    }
  }
  return result;
}

function search(question) {
  const started = performance.now();
  const chunks = Object.entries(load().documents).flatMap(([filename, text]) =>
    chunk(text).map((part, index) => ({ filename, chunk_index: index, text: part })),
  );
  const all = chunks.flatMap((source) =>
    passages(source.text).map((passage) => ({ ...passage, source, words: new Set(terms(passage.match)) })),
  );
  const asked = [...new Set(terms(question))];
  const expected = EXPECTS.find(([kind]) => kind.test(question))?.[1];
  const rarity = (word) => Math.log(1 + all.length / (1 + all.filter((p) => p.words.has(word)).length));
  const ranked = all
    .map((passage) => {
      const hits = asked.filter((word) => passage.words.has(word));
      const score = hits.reduce((sum, word) => sum + rarity(word), 0) / Math.sqrt(4 + passage.words.size);
      const fits = expected?.test(passage.answer) ? 1.4 : 1;
      return { ...passage, score: score * fits, coverage: asked.length ? hits.length / asked.length : 0 };
    })
    .filter((passage) => passage.coverage >= 0.34)
    .sort((a, b) => b.score - a.score);

  const best = ranked.filter((passage) => passage.score >= ranked[0].score * 0.85).slice(0, 2);
  const sources = [...new Set(ranked.map((passage) => passage.source))].slice(0, 3);

  load().latencies.push((performance.now() - started) / 1000);
  save();
  return {
    question,
    answer: best.length ? [...new Set(best.map((passage) => passage.answer))].join("\n\n") : NOT_FOUND,
    sources,
  };
}

const listDocuments = () =>
  Object.keys(load().documents)
    .sort()
    .map((filename) => ({ filename, chunk_count: chunk(load().documents[filename]).length }));
const countChunks = () => listDocuments().reduce((sum, item) => sum + item.chunk_count, 0);

function percentile(values, share) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(share * sorted.length) - 1)] : 0;
}

export const demo = {
  searchQuestion: async (question) => search(question.trim()),
  getDocuments: async () => ({ documents: listDocuments() }),
  async uploadDocument(file) {
    if (!file.name.toLowerCase().endsWith(".txt")) throw new Error("Only .txt files are supported");
    if (file.size > MAX_FILE_BYTES) throw new Error("That file is too big for the demo. Use one under 500 KB.");
    const text = await file.text();
    if (!text.trim()) throw new Error("That file is empty");
    load().documents[file.name] = text;
    save();
    return { filename: file.name, chunk_count: chunk(text).length };
  },
  async deleteDocument(filename) {
    delete load().documents[filename];
    save();
    return { filename };
  },
  reindexDocuments: async () => ({ document_count: listDocuments().length, chunk_count: countChunks() }),
  getHealth: async () => ({ documents: listDocuments().length, chunks: countChunks() }),
  async getMetrics() {
    const { latencies } = load();
    return {
      queries: latencies.length,
      median_latency: percentile(latencies, 0.5),
      p95_latency: percentile(latencies, 0.95),
    };
  },
};
