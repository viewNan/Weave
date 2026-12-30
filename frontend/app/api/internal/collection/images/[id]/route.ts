import { failure, service } from '../../server';

export const dynamic = 'force-dynamic';
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { type, body, final } = await (await service()).image((await params).id, new URL(request.url).searchParams.get('size') === 'small');
    // A picture never changes under its id, so the owner's browser may keep it. An original standing in for the small version is asked for again soon.
    return new Response(body as BodyInit, { headers: { 'Content-Type': type, 'Cache-Control': final ? 'private, max-age=31536000, immutable' : 'private, max-age=600', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" } });
  } catch (error) { return failure(error); }
}
