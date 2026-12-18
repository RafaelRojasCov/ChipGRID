import { SlidersVertical } from 'lucide-react';
import { strings } from '../../i18n';
import { IconButton } from '../components/Button';

/** Header button that swaps the bottom panel between the piano roll and the mixer. */
export function MixerToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const t = strings.mixer;
  return <IconButton icon={SlidersVertical} label={open ? t.close : t.open} hint={t.openHint} pressed={open} onClick={onToggle} />;
}
