import { getCloudflareContext } from '@opennextjs/cloudflare';
import { Button } from '../../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../../components/ui/card';
import { OAuthError, OAuthStore } from '../../../features/mcp/oauth';
import type { PracticeDatabase } from '../../../features/practice/service';

export const dynamic = 'force-dynamic';

const fields = ['response_type', 'client_id', 'redirect_uri', 'code_challenge', 'code_challenge_method', 'state', 'scope', 'resource'] as const;

/** OAuth approval for the MCP connector. Edge Access and the Worker guard make sure only the owner reaches it. */
export default async function ConnectPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  const params = Object.fromEntries(fields.map(key => [key, typeof raw[key] === 'string' ? raw[key] : ''])) as Record<(typeof fields)[number], string>;
  const { env } = await getCloudflareContext({ async: true });
  let problem = '', name = '', host = '';
  try {
    const request = await new OAuthStore(env.PUSH_SUBSCRIPTIONS_DB as unknown as PracticeDatabase).authorization(params);
    name = request.client.name;
    const target = new URL(request.redirectUri);
    host = target.protocol === 'http:' ? `本机（${target.host}）` : target.host;
  } catch (error) {
    problem = error instanceof OAuthError ? error.message : '暂时无法读取连接请求，请确认数据库迁移已应用。';
  }

  return (
    <div className="mx-auto w-full max-w-lg px-4 py-10 sm:py-16">
      <Card>
        <CardHeader>
          <CardTitle className="!text-xl">连接 AI 应用</CardTitle>
          <CardDescription>{problem ? '这个连接请求无法继续。' : '批准后，这个应用可以读取和修改你的练习题库，也能看到你在「闪光点」里写的内容、查找和修改「收集」。'}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {problem ? <p className="text-sm text-foreground">{problem}</p> : (
            <>
              <dl className="divide-y border-y text-sm">
                <div className="flex justify-between gap-4 px-4 py-3"><dt className="text-muted-foreground">应用</dt><dd className="truncate font-medium">{name}</dd></div>
                <div className="flex justify-between gap-4 px-4 py-3"><dt className="text-muted-foreground">授权后返回</dt><dd className="truncate font-medium">{host}</dd></div>
              </dl>
              <p className="text-sm text-muted-foreground">它可以查看题目和练习记录，添加题目、点评、复习计划和面试，也可以修改题目内容。它还可以查看「闪光点」的全部记录，帮你添加新的，但不能修改或删除。「收集」里的内容它可以查找、添加、修改和归档。练习内容也不能删除或归档。如果你没有在 AI 应用里发起连接，请点拒绝。</p>
              <form method="post" action="/api/internal/mcp/authorize" className="flex justify-end gap-2">
                {fields.map(key => <input key={key} type="hidden" name={key} value={params[key]} />)}
                <Button type="submit" name="decision" value="deny" variant="outline">拒绝</Button>
                <Button type="submit" name="decision" value="approve">批准连接</Button>
              </form>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
