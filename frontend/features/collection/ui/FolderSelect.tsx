'use client';
import { childFolders, type Folder } from '../domain';

/** Every folder in tree order, with its place in front of it. `without` leaves out a folder and everything in it. */
export default function FolderSelect({ folders, value, none, label, without, onChange }: { folders: Folder[]; value: string; none: string; label?: string; without?: ReadonlySet<string>; onChange: (event: { target: { value: string } }) => void }) {
  const options = (parent: string | null, path: string): React.ReactNode[] => childFolders(folders, parent).filter(folder => !without?.has(folder.id)).flatMap(folder => [<option key={folder.id} value={folder.id}>{path + folder.name}</option>, ...options(folder.id, `${path}${folder.name} / `)]);
  return <select value={value} aria-label={label} onChange={onChange} className="block h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><option value="">{none}</option>{options(null, '')}</select>;
}
