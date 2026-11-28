import knowledgeIndexJson from "@/modules/ai-chat/generated/knowledge-index.json";

type KnowledgeChunk = {
  id: string;
  source: string;
  title: string;
  heading: string;
  content: string;
  priority: number;
};

export type KnowledgeSearchResult = KnowledgeChunk & { score: number };

const knowledgeIndex = knowledgeIndexJson as KnowledgeChunk[];
const stopWords = new Set([
  "como", "cual", "cuando", "donde", "para", "porque", "sobre", "desde", "hasta", "entre",
  "este", "esta", "estos", "estas", "tiene", "debe", "puede", "hacer", "quiero", "necesito",
  "los", "las", "una", "uno", "unos", "unas", "del", "por", "con", "sin", "que", "son",
]);

function normalize(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function queryTerms(query: string) {
  return [...new Set(normalize(query).split(/\s+/).filter((term) => term.length >= 3 && !stopWords.has(term)))];
}

function occurrences(text: string, term: string) {
  let count = 0;
  let index = text.indexOf(term);
  while (index >= 0 && count < 4) {
    count += 1;
    index = text.indexOf(term, index + term.length);
  }
  return count;
}

export function searchFunctionalKnowledge(query: string, limit = 5): KnowledgeSearchResult[] {
  const normalizedQuery = normalize(query);
  const terms = queryTerms(query);
  if (!terms.length) return [];

  return knowledgeIndex.map((chunk) => {
    const source = normalize(`${chunk.source} ${chunk.title}`);
    const heading = normalize(chunk.heading);
    const content = normalize(chunk.content);
    let score = content.includes(normalizedQuery) || heading.includes(normalizedQuery) ? 18 : 0;
    for (const term of terms) {
      if (source.includes(term)) score += 4;
      if (heading.includes(term)) score += 9;
      score += occurrences(content, term) * 2;
    }
    if (score > 0) score += chunk.priority;
    return { ...chunk, score };
  }).filter((chunk) => chunk.score > 0)
    .sort((left, right) => right.score - left.score || right.priority - left.priority || left.source.localeCompare(right.source))
    .slice(0, Math.max(1, Math.min(limit, 8)));
}

export function functionalKnowledgeStats() {
  return {
    chunks: knowledgeIndex.length,
    sources: [...new Set(knowledgeIndex.map((chunk) => chunk.source))],
  };
}
