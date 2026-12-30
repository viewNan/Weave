import type { PracticeDatabase } from '../practice/service.ts';
import type { IndexEnv } from './search-index.ts';
import { createOrganizer } from './organize.ts';
import { CollectionService, type ImageStore } from './service.ts';

export type CollectionEnv = IndexEnv & { PUSH_SUBSCRIPTIONS_DB?: unknown; COLLECTION_IMAGES?: unknown; COLLECTION_RESIZER?: unknown; OPENAI_API_KEY?: string };
/** The part of the Cloudflare Images binding this uses. */
type Resizer = { input(file: ReadableStream): { transform(options: object): { output(options: object): Promise<{ response(): Response }> } } };
/** LangChain is loaded only when the search bindings are there, and only for requests that need it. */
export async function createCollectionService(env: CollectionEnv, clock?: () => Date) {
  const index = env.AI && env.COLLECTION_VECTORS ? (await import('./search-index.ts')).createSearchIndex(env) : null;
  const resizer = env.COLLECTION_RESIZER as Resizer | undefined;
  const shrink = resizer ? async (file: ReadableStream) => new Uint8Array(await (await resizer.input(file).transform({ width: 640, fit: 'scale-down' }).output({ format: 'image/webp', quality: 80 })).response().arrayBuffer()) : null;
  return new CollectionService(env.PUSH_SUBSCRIPTIONS_DB as PracticeDatabase, index, (env.COLLECTION_IMAGES as ImageStore | undefined) ?? null, clock, shrink, env.OPENAI_API_KEY ? createOrganizer(env.OPENAI_API_KEY) : null);
}
