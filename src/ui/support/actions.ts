import { getLocale } from '../../i18n';
import { openExternal } from '../../platform/openExternal';
import { getSystemInfo } from '../../platform/systemInfo';
import { originText, supportUrl, type SupportAction } from './links';

/** Opens the GitHub page for a support action; reports carry where they come from. */
export async function runSupportAction(action: SupportAction): Promise<void> {
  const origin = action === 'star' ? '' : originText(await getSystemInfo(), getLocale());
  await openExternal(supportUrl(action, origin));
}
