// Search by meaning: LangChain splits the text, turns it into vectors with Workers AI and keeps them in Vectorize.
// D1 stays the source; everything here can be rebuilt from it.
import { CloudflareVectorizeStore, CloudflareWorkersAIEmbeddings } from '@langchain/cloudflare';
import { Document } from '@langchain/core/documents';
import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import { MIN_SCORE } from './domain.ts';

/** Reads Chinese, Japanese and English; 1024 dimensions, cosine. Another model needs a new index. */
const MODEL = '@cf/baai/bge-m3';
const PIECES = 20;

export type Indexed = { number: number; heading: string; text: string; body: string };
export type SearchIndex = {
  /** Replaces the item's vectors and returns how many there are now. */
  put(item: Indexed, previous: number): Promise<number>;
  remove(number: number, count: number): Promise<void>;
  /** Item numbers, best first. */
  find(query: string, limit: number, minimum?: number): Promise<{ number: number; score: number }[]>;
};
export type IndexEnv = { AI?: unknown; COLLECTION_VECTORS?: unknown };
type StoreArgs = ConstructorParameters<typeof CloudflareVectorizeStore>[1];
type EmbeddingArgs = ConstructorParameters<typeof CloudflareWorkersAIEmbeddings>[0];

const vectorId = (number: number, piece: number) => `${number}:${piece}`;
const ids = (number: number, from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, index) => vectorId(number, from + index));

/** Null when the bindings are missing: search then works by words only. */
export function createSearchIndex(env: IndexEnv): SearchIndex | null {
  if (!env.AI || !env.COLLECTION_VECTORS) return null;
  const embeddings = new CloudflareWorkersAIEmbeddings({ binding: env.AI, model: MODEL, maxRetries: 1 } as EmbeddingArgs);
  const store = new CloudflareVectorizeStore(embeddings, { index: env.COLLECTION_VECTORS, maxRetries: 1 } as StoreArgs);
  const splitter = new RecursiveCharacterTextSplitter({ chunkSize: 800, chunkOverlap: 80, separators: ['\n\n', '\n', '。', '. ', ' ', ''] });
  return {
    async put(item, previous) {
      // The first piece describes the item; a long text adds its own pieces, each under the title so it still says what it is about.
      const pieces = item.body ? (await splitter.splitText(item.body)).slice(0, PIECES) : [];
      const documents = [item.text, ...pieces.map(piece => `${item.heading}\n${piece}`)].map(pageContent => new Document({ pageContent, metadata: { number: item.number } }));
      await store.addDocuments(documents, { ids: ids(item.number, 0, documents.length) });
      if (previous > documents.length) await store.delete({ ids: ids(item.number, documents.length, previous) });
      return documents.length;
    },
    async remove(number, count) { if (count) await store.delete({ ids: ids(number, 0, count) }); },
    async find(query, limit, minimum = MIN_SCORE) {
      const best = new Map<number, number>();
      for (const [document, score] of await store.similaritySearchWithScore(query, Math.min(50, limit * 3))) {
        const number = Number(document.metadata.number);
        if (score >= minimum && score > (best.get(number) ?? 0)) best.set(number, score);
      }
      return [...best].map(([number, score]) => ({ number, score })).sort((a, b) => b.score - a.score).slice(0, limit);
    },
  };
}
