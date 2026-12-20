import type { SystemInfo } from '../../platform/systemInfo';

export const REPO = 'https://github.com/RafaelRojasCov/ChipGRID';

export type SupportAction = 'star' | 'feedback' | 'issue';

/**
 * Says where a report comes from: app, platform, OS and language. Never user content, song data,
 * paths, names or emails.
 */
export function originText(info: SystemInfo, language: string): string {
  const parts = ['ChipGRID app (' + info.kind + ')'];
  if (info.appVersion) parts.push(`v${info.appVersion}`);
  if (info.kind === 'web' && info.browser) parts.push(info.browser);
  const os = [info.os, info.osVersion].filter(Boolean).join(' ');
  parts.push(info.kind === 'desktop' && info.arch ? `${os} (${info.arch})` : os);
  parts.push(`language: ${language}`);
  return parts.join(' · ');
}

const TEMPLATES = {
  feedback: { template: 'app-feedback.yml', title: '[Feedback] ' },
  issue: { template: 'app-bug.yml', title: '[Bug] ' },
} as const;

export function supportUrl(action: SupportAction, origin: string): string {
  if (action === 'star') return REPO;
  const { template, title } = TEMPLATES[action];
  const query = new URLSearchParams({ template, title, origin });
  return `${REPO}/issues/new?${query.toString()}`;
}
