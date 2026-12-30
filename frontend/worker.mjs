import { alertFailure } from './features/alerts/alert-service.ts';
import { guardRequest } from './features/access/server/access-guard.ts';
import { demoGate, demoRateLimit, isDemoWorker } from './features/demo/gate.ts';
import { ensureDemoDatabase, resetDemoDatabase } from './features/demo/reset.ts';
import { createCollectionService } from './features/collection/env.ts';
import { handleMcpRequest } from './features/mcp/http.ts';
import { createMorningBriefServiceFromEnv } from './features/morning-brief/services/create-morning-brief-service.ts';
import { createRecipeServiceFromEnv } from './features/recipes/services/create-recipe-service.ts';
import { D1NotificationPreferences } from './features/push/infrastructure/d1-notification-preferences.ts';
import { handleCdnCgiImageRequest, handleImageRequest } from './.open-next/cloudflare/images.js';
import { runWithCloudflareRequestContext } from './.open-next/cloudflare/init.js';
import { maybeGetSkewProtectionResponse } from './.open-next/cloudflare/skew-protection.js';
import { handler as middlewareHandler } from './.open-next/middleware/handler.mjs';

export { DOQueueHandler } from './.open-next/.build/durable-objects/queue.js';
export { DOShardedTagCache } from './.open-next/.build/durable-objects/sharded-tag-cache.js';
export { BucketCachePurge } from './.open-next/.build/durable-objects/bucket-cache-purge.js';

export default {
  async fetch(request, env, ctx) {
    if (isDemoWorker(env)) {
      // Company demo: public, no sign-in. MCP, push and AI routes stay closed.
      const rejection = await demoRateLimit(request, env) ?? demoGate(request);
      if (rejection) return rejection;
      if (!env.PUSH_SUBSCRIPTIONS_DB || !await ensureDemoDatabase(env.PUSH_SUBSCRIPTIONS_DB)) {
        return new Response('This Worker is in demo mode, but its database is not the demo database.', { status: 503, headers: { 'Cache-Control': 'no-store' } });
      }
    } else {
      // MCP and its OAuth endpoints check their own tokens; the approval page stays behind Access.
      const mcp = await handleMcpRequest(request, env);
      if (mcp) return mcp;

      const rejection = await guardRequest(request, env);
      if (rejection) return rejection;
    }

    return runWithCloudflareRequestContext(request, env, ctx, async () => {
      const response = maybeGetSkewProtectionResponse(request);
      if (response) return response;

      const url = new URL(request.url);
      if (url.pathname.startsWith('/cdn-cgi/image/')) return handleCdnCgiImageRequest(url, env);
      if (url.pathname === `${globalThis.__NEXT_BASE_PATH__}/_next/image${globalThis.__TRAILING_SLASH__ ? '/' : ''}`) {
        return handleImageRequest(url, request.headers, env);
      }

      const reqOrResp = await middlewareHandler(request, env, ctx);
      if (reqOrResp instanceof Response) return reqOrResp;
      const { handler } = await import('./.open-next/server-functions/default/handler.mjs');
      return handler(reqOrResp, env, ctx, request.signal);
    });
  },
  scheduled(controller, env, ctx) {
    if (isDemoWorker(env)) {
      // The demo's only scheduled job: restore the fictional data every day.
      ctx.waitUntil(resetDemoDatabase(env.PUSH_SUBSCRIPTIONS_DB).catch(async error => {
        console.error('Demo reset failed.', error);
        await alertFailure(env, { job: 'demo_reset', error });
      }));
      return;
    }
    // Items the search index missed when they were saved.
    ctx.waitUntil((async () => { const collection = await createCollectionService(env); await collection.sync(50); await collection.refreshNear(); })()
      .catch(error => console.error('Collection index update failed.', error instanceof Error ? error.name : 'UnknownError')));
    ctx.waitUntil((async () => {
      const preferences = await new D1NotificationPreferences(env.PUSH_SUBSCRIPTIONS_DB).read();
      if (controller.cron === '0 9 * * *') {
        if (!preferences.daily_recipe) return;
        const service = createRecipeServiceFromEnv(env);
        await service.getOrCreateDaily();
        const result = await service.pushToday();
        if (result?.pushStatus === 'failed') await alertFailure(env, { job: 'daily_recipe_push', error: new Error('推送状态为 failed') });
      } else {
        if (!preferences.morning_brief) return;
        const result = await createMorningBriefServiceFromEnv(env).generateAndPushToday();
        if (result.pushStatus === 'failed') await alertFailure(env, { job: 'morning_brief_push', error: new Error('推送状态为 failed'),
          detail: `accepted=${result.pushAccepted}, rejected=${result.pushRejected}, invalidated=${result.pushInvalidated}` });
      }
    })().catch(async error => {
      console.error('Scheduled daily feature failed.', error);
      await alertFailure(env, { job: controller.cron === '0 9 * * *' ? 'daily_recipe' : 'morning_brief', error });
    }));
  },
};
