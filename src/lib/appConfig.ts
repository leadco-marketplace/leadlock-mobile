import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { BASE } from '@/api/client';

export type PlatformAppConfig = {
  minVersion: string;
  latestVersion: string;
  storeUrl: string;
};

export type AppConfig = {
  ios: PlatformAppConfig;
  android: PlatformAppConfig;
};

export type VersionGate =
  | { kind: 'none' }
  | { kind: 'required'; storeUrl: string }
  | { kind: 'available'; storeUrl: string; latestVersion: string };

export function currentAppVersion(): string {
  return Constants.expoConfig?.version ?? Constants.nativeAppVersion ?? '0.0.0';
}

/** Negative when a < b, 0 when equal, positive when a > b. */
export function compareVersions(a: string, b: string): number {
  const left = parts(a);
  const right = parts(b);
  const len = Math.max(left.length, right.length);
  for (let i = 0; i < len; i++) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function parts(version: string): number[] {
  return String(version)
    .trim()
    .replace(/^v/i, '')
    .split('.')
    .map((part) => {
      const n = Number.parseInt(part, 10);
      return Number.isFinite(n) ? n : 0;
    });
}

function asPlatform(raw: unknown): PlatformAppConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const minVersion = typeof row.minVersion === 'string' ? row.minVersion : '';
  const latestVersion = typeof row.latestVersion === 'string' ? row.latestVersion : '';
  const storeUrl = typeof row.storeUrl === 'string' ? row.storeUrl : '';
  if (!minVersion && !latestVersion) return null;
  return { minVersion, latestVersion, storeUrl };
}

/**
 * Public app config. Any failure, including 404, returns null so the app
 * continues with no update prompt.
 */
export async function fetchAppConfig(): Promise<AppConfig | null> {
  try {
    const res = await fetch(`${BASE}/api/app-config?_t=${Date.now()}`, {
      headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' },
    });
    if (!res.ok) return null;
    const body = await res.json();
    const ios = asPlatform(body?.ios);
    const android = asPlatform(body?.android);
    if (!ios || !android) return null;
    return { ios, android };
  } catch {
    return null;
  }
}

export function gateForConfig(config: AppConfig | null, version = currentAppVersion()): VersionGate {
  if (!config) return { kind: 'none' };
  const platform = Platform.OS === 'android' ? config.android : config.ios;
  if (platform.minVersion && compareVersions(version, platform.minVersion) < 0) {
    return { kind: 'required', storeUrl: platform.storeUrl };
  }
  if (platform.latestVersion && compareVersions(version, platform.latestVersion) < 0) {
    return { kind: 'available', storeUrl: platform.storeUrl, latestVersion: platform.latestVersion };
  }
  return { kind: 'none' };
}
