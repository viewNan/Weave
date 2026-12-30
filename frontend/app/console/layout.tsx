import './console.css';
import { paletteScript } from '../../features/appearance/palettes';
import { ConsoleShell } from './ConsoleShell';

export default function ConsoleLayout({ children }: { children: React.ReactNode }) {
  return <><script dangerouslySetInnerHTML={{ __html: paletteScript }}/><ConsoleShell>{children}</ConsoleShell></>;
}
