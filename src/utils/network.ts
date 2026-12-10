import { CLOUDFLARE_ALL_PORTS, CloudflarePort, SecretType } from '../types/proxy';

export function isValidIPv4(ip: string): boolean {
  const trimmed = ip.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 4) return false;
  return parts.every((part) => {
    if (!/^\d{1,3}$/.test(part)) return false;
    if (part.length > 1 && part.startsWith('0')) return false;
    const num = Number(part);
    return num >= 0 && num <= 255;
  });
}

export function stripIPv6Brackets(ip: string): string {
  const trimmed = ip.trim();
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function isValidIPv6(ip: string): boolean {
  const clean = stripIPv6Brackets(ip);
  if (!clean || clean.length > 45) return false;
  if (!clean.includes(':')) return false;

  const doubleColonParts = clean.split('::');
  if (doubleColonParts.length > 2) return false;

  const validateGroup = (group: string) => /^[0-9a-fA-F]{1,4}$/.test(group);

  if (doubleColonParts.length === 2) {
    const left = doubleColonParts[0] ? doubleColonParts[0].split(':') : [];
    const right = doubleColonParts[1] ? doubleColonParts[1].split(':') : [];
    const totalGroups = left.length + right.length;
    if (totalGroups >= 8) return false;
    return left.every(validateGroup) && right.every(validateGroup);
  }

  const groups = clean.split(':');
  if (groups.length !== 8) return false;
  return groups.every(validateGroup);
}

export function isValidHostname(host: string): boolean {
  const trimmed = host.trim();
  if (!trimmed || trimmed.length > 253) return false;
  if (isValidIPv4(trimmed) || isValidIPv6(trimmed)) return false;
  return /^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/.test(
    trimmed
  );
}

export function detectAddressKind(addr: string): 'ipv4' | 'ipv6' | 'domain' | 'custom' | 'empty' {
  const trimmed = addr.trim();
  if (!trimmed) return 'empty';
  if (isValidIPv4(trimmed)) return 'ipv4';
  if (isValidIPv6(trimmed)) return 'ipv6';
  if (isValidHostname(trimmed)) return 'domain';
  return 'custom';
}

export function isValidCloudflarePort(port: number): port is CloudflarePort {
  return (CLOUDFLARE_ALL_PORTS as readonly number[]).includes(port);
}

export function generateRandomHex(byteLength = 16): string {
  const arr = new Uint8Array(byteLength);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function generateXorKey(length = 24): string {
  const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*';
  const arr = new Uint8Array(length);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => charset[b % charset.length]).join('');
}

export function stringToHex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function buildFinalSecret(
  type: SecretType,
  baseHex32: string,
  fakeTlsDomain: string
): string {
  const cleanHex = baseHex32.replace(/[^0-9a-fA-F]/g, '').toLowerCase().slice(0, 32).padEnd(32, '0');
  if (type === 'dd') {
    return `dd${cleanHex}`;
  }
  if (type === 'ee') {
    const cleanDomain = (fakeTlsDomain || 'cloudflare.com').trim().toLowerCase();
    return `ee${cleanHex}${stringToHex(cleanDomain)}`;
  }
  return cleanHex;
}

export function buildTelegramProxyLinks(server: string, port: number, secret: string) {
  const normalizedServer = isValidIPv6(server) ? stripIPv6Brackets(server) : server.trim();
  const params = `server=${encodeURIComponent(normalizedServer)}&port=${encodeURIComponent(String(port))}&secret=${encodeURIComponent(secret)}`;
  return {
    tgUrl: `tg://proxy?${params}`,
    httpsUrl: `https://t.me/proxy?${params}`,
    normalizedServer,
  };
}

export function maskSecretValue(val: string, visibleEnd = 4): string {
  if (!val) return '—';
  if (val.length <= visibleEnd + 4) return '•'.repeat(val.length);
  return `${val.slice(0, 4)}${'•'.repeat(Math.min(12, val.length - 4 - visibleEnd))}${val.slice(-visibleEnd)}`;
}

export type CloudflareTokenPurpose = 'full' | 'database' | 'worker';

export function buildCloudflareTokenUrl(
  purpose: CloudflareTokenPurpose,
  accountId?: string
): string {
  const cleanAcc = accountId?.trim();
  const accScope = cleanAcc && /^[a-fA-F0-9]{32}$/.test(cleanAcc) ? cleanAcc : '*';

  const permissionsByPurpose: Record<
    CloudflareTokenPurpose,
    { name: string; keys: Array<{ key: string; type: 'read' | 'edit' }> }
  > = {
    full: {
      name: 'Magnus Proxy Full Token (Worker + DB)',
      keys: [
        { key: 'workers_scripts', type: 'edit' },
        { key: 'workers_kv_storage', type: 'edit' },
        { key: 'd1', type: 'edit' },
        { key: 'account_settings', type: 'read' },
      ],
    },
    database: {
      name: 'Magnus Database Token (KV + D1)',
      keys: [
        { key: 'workers_kv_storage', type: 'edit' },
        { key: 'd1', type: 'edit' },
      ],
    },
    worker: {
      name: 'Magnus Worker Token (Read + Edit)',
      keys: [
        { key: 'workers_scripts', type: 'edit' },
        { key: 'account_settings', type: 'read' },
      ],
    },
  };

  const spec = permissionsByPurpose[purpose];
  const params = new URLSearchParams({
    permissionGroupKeys: JSON.stringify(spec.keys),
    accountId: accScope,
    name: spec.name,
  });

  return `https://dash.cloudflare.com/profile/api-tokens?${params.toString()}`;
}
