import { MAX_IMAGE_BYTES } from '../../../../../features/collection/domain';
import { PracticeError } from '../../../../../features/practice/domain';
import { requireSameOrigin } from '../../../../../features/recipes/server/auth';
import { failure, headers, service } from '../server';

export const dynamic = 'force-dynamic';
/** ?item=C0001, with the file as the body. */
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    if (Number(request.headers.get('content-length')) > MAX_IMAGE_BYTES) throw new PracticeError('图片不能超过 10 MB。', 413);
    return Response.json({ image: await (await service()).addImage(new URL(request.url).searchParams.get('item'), new Uint8Array(await request.arrayBuffer())) }, { status: 201, headers });
  } catch (error) { return failure(error); }
}
