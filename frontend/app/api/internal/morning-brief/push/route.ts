import { RecipeError } from '../../../../../features/recipes/domain';
import { requireSameOrigin } from '../../../../../features/recipes/server/auth';
import { createMorningBriefService } from '../../../../../features/morning-brief/services/create-morning-brief-service';

export async function POST(request: Request) { try { requireSameOrigin(request); return Response.json(await (await createMorningBriefService()).pushToday({ resend:true })); } catch (error) { return Response.json({ error:error instanceof Error ? error.message : '推送失败。' }, { status:error instanceof RecipeError ? error.status : 400 }); } }
