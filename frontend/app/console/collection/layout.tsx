import { Suspense } from 'react';
import Collection from '../../../features/collection/ui/Collection';
/** The whole page is drawn here and reads the address itself, so moving between items keeps the tree and the list loaded. */
export default function CollectionLayout({ children }: { children: React.ReactNode }) { return <Suspense><Collection />{children}</Suspense>; }
