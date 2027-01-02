import { Platform } from '@symbiote-native/engine';

export function fullUUID(uuid: string): string {
  if (uuid.length === 4) {
    return `0000${uuid.toLowerCase()}-0000-1000-8000-00805f9b34fb`;
  }
  if (uuid.length === 8) {
    return `${uuid.toLowerCase()}-0000-1000-8000-00805f9b34fb`;
  }
  return uuid.toLowerCase();
}

export function fillStringWithArguments(
  value: string,
  values: Record<string, string | number | null | undefined>,
): string {
  return value.replace(/\{([^}]+)\}/g, (_, arg: string) => {
    const entry = values[arg];
    return entry != null && entry !== '' ? String(entry) : '?';
  });
}

export const isIOS = Platform.select({ ios: true, default: false });
