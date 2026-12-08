// Reads content/knowledge/*.md: the only allowed source of company facts for Claude and for text on creatives.
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

export const KNOWLEDGE_DIR = join(process.cwd(), "content", "knowledge");

export type KnowledgeFile = { name: string; text: string; todoCount: number };

const stripComments = (s: string) => s.replace(/<!--[\s\S]*?-->/g, "");
/** "Fact text (source: https://…)" → "Fact text". Sources stay in the files for checking, not on images. */
export const stripSource = (s: string) => s.replace(/\s*\((?:source|sources):[^)]*\)\s*$/i, "").trim();

export async function readKnowledge(): Promise<KnowledgeFile[]> {
  const files = (await readdir(KNOWLEDGE_DIR)).filter((f) => f.endsWith(".md") && f !== "README.md").sort();
  return Promise.all(files.map(async (name) => {
    const text = stripComments(await readFile(join(KNOWLEDGE_DIR, name), "utf8"));
    return { name, text, todoCount: (text.match(/\bTODO\b/g) ?? []).length };
  }));
}

/** Bullets under "## <heading>" in a knowledge file, skipping anything still marked TODO. */
export async function knowledgeBullets(file: string, heading: string): Promise<string[]> {
  const text = stripComments(await readFile(join(KNOWLEDGE_DIR, file), "utf8"));
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => l.trim().toLowerCase() === `## ${heading}`.toLowerCase());
  if (start < 0) return [];
  const out: string[] = [];
  for (const l of lines.slice(start + 1)) {
    if (/^#{1,2}\s/.test(l)) break;
    const m = l.match(/^\s*(?:[-*]|\d+\.)\s+(.*)$/);
    if (m && m[1].trim() && !/\bTODO\b/.test(m[1])) out.push(stripSource(m[1]));
  }
  return out;
}

/** Facts approved for use word for word on images. */
export const postReadyFacts = (file: string) => knowledgeBullets(file, "Post-ready facts");

/** Post-ready facts from every knowledge file, by file (the only facts the composer lets people put on images). */
export async function postReadyByFile() {
  const files = (await readdir(KNOWLEDGE_DIR)).filter((f) => f.endsWith(".md") && f !== "README.md").sort();
  return Promise.all(files.map(async (file) => ({ file, facts: await postReadyFacts(file) })));
}
export const allPostReadyFacts = async () => (await postReadyByFile()).flatMap((f) => f.facts);
