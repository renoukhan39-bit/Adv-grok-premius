export const KNOWLEDGE_FILE_BYTES = 128 * 1024;
export const KNOWLEDGE_PROJECT_BYTES = 512 * 1024;
export const KNOWLEDGE_DOCUMENTS = 16;
export const KNOWLEDGE_QUERY_MAX = 160;
export const KNOWLEDGE_EXTENSIONS = [
  ".txt", ".md", ".markdown", ".json", ".jsonl", ".csv", ".ts", ".tsx", ".js", ".jsx", ".py", ".rs", ".go", ".java",
];

export interface KnowledgeDocument {
  id: string;
  name: string;
  bytes: number;
  updatedAt: number;
}

export interface KnowledgePassage {
  documentId: string;
  name: string;
  firstLine: number;
  lastLine: number;
  text: string;
}

export function knowledgeFileName(name: string): boolean {
  if (!name || name.length > 160 || name.startsWith(".") || /[/\\\p{Cc}\p{Cf}]/u.test(name)) return false;
  return KNOWLEDGE_EXTENSIONS.includes(name.slice(name.lastIndexOf(".")).toLowerCase());
}

export function knowledgeCitation({ name, firstLine, lastLine }: KnowledgePassage): string {
  return `${name}:${firstLine}${firstLine === lastLine ? "" : `–${lastLine}`}`;
}

export function quotedKnowledgePassage(passage: KnowledgePassage, heading: string): string {
  const quote = `${knowledgeCitation(passage)}\n\n${passage.text}`;
  const longestRun = Math.max(2, ...Array.from(quote.matchAll(/`+/g), (match) => match[0].length));
  const fence = "`".repeat(longestRun + 1);
  return `${heading}\n\n${fence}\n${quote}\n${fence}`;
}
