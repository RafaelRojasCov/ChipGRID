import { isTauri } from '@tauri-apps/api/core';

export interface SystemInfo {
  kind: 'desktop' | 'web';
  os: string;
  /** Operating system version, when reliably known. */
  osVersion?: string;
  arch?: string;
  /** App version (desktop only). */
  appVersion?: string;
  /** Browser name and version (web only). */
  browser?: string;
}

function parseBrowser(ua: string): string {
  const match =
    /(Edg|OPR|Firefox|Chrome|CriOS|FxiOS)\/([\d.]+)/.exec(ua) ?? /Version\/([\d.]+).*Safari/.exec(ua);
  if (!match) return 'unknown browser';
  if (match.length === 2) return `Safari ${match[1]}`;
  const names: Record<string, string> = { Edg: 'Edge', OPR: 'Opera', CriOS: 'Chrome', FxiOS: 'Firefox' };
  return `${names[match[1]!] ?? match[1]} ${match[2]!.split('.')[0]}`;
}

function parseOs(ua: string, platform?: string): string {
  if (platform && /^(macOS|Windows|Linux|Android|Chrome OS)$/.test(platform)) return platform;
  if (/Android/.test(ua)) return 'Android';
  if (/iPhone|iPad/.test(ua)) return 'iOS';
  if (/Windows/.test(ua)) return 'Windows';
  if (/Mac OS X|Macintosh/.test(ua)) return 'macOS';
  if (/Linux|X11/.test(ua)) return 'Linux';
  return 'unknown OS';
}

/** Reads the environment from the user agent. Never throws. */
export function webSystemInfo(): SystemInfo {
  const nav = globalThis.navigator as (Navigator & { userAgentData?: { platform?: string } }) | undefined;
  const ua = nav?.userAgent ?? '';
  return { kind: 'web', os: parseOs(ua, nav?.userAgentData?.platform), browser: parseBrowser(ua) };
}

/** Where the app runs: desktop gets the details from the Rust side, web from the user agent. */
export async function getSystemInfo(): Promise<SystemInfo> {
  if (isTauri()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const info = await invoke<{ os: string; osVersion?: string; arch?: string; appVersion?: string }>('system_info');
      return { kind: 'desktop', ...info };
    } catch {
      return { ...webSystemInfo(), kind: 'desktop' };
    }
  }
  return webSystemInfo();
}
