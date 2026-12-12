// The company demo build sets NEXT_PUBLIC_WEAVE_DEMO=true (see docs/demo-deploy.zh-CN.md).
// Next.js inlines it at build time, so the client and server bundles agree.
import { hiddenInDemo } from '../features/demo/pages.ts';

export const demoMode = process.env.NEXT_PUBLIC_WEAVE_DEMO === 'true';

/** False for links to pages the demo build leaves out. */
export const shownInBuild = (href: string) => !demoMode || !hiddenInDemo(href);
