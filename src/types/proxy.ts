export type SecretType = 'standard' | 'dd' | 'ee';

export type ObfuscationMode = 'cf-safe' | 'full-xor';

export const CLOUDFLARE_HTTPS_PORTS = [443, 2053, 2083, 2087, 2096, 8443] as const;
export const CLOUDFLARE_HTTP_PORTS = [80, 8080, 8880, 2052, 2082, 2086, 2095] as const;
export const CLOUDFLARE_ALL_PORTS = [
  ...CLOUDFLARE_HTTPS_PORTS,
  ...CLOUDFLARE_HTTP_PORTS,
] as const;

export type CloudflarePort = (typeof CLOUDFLARE_ALL_PORTS)[number];

export interface ProxyConfig {
  proxyName: string;
  address: string;
  port: CloudflarePort;
  secretType: SecretType;
  secretHex: string;
  fakeTlsDomain: string;
  adminToken: string;
  cfAccountId: string;
  cfApiToken: string;
  cfWorkerName: string;
  cfKvNamespaceId: string;
  startInDeployerMode: boolean;
  xorKey: string;
  obfuscationMode: ObfuscationMode;
}

export interface SavedProfile {
  id: string;
  savedAt: string;
  label: string;
  config: ProxyConfig;
  deployedUrl?: string;
}

export interface GeneratedWorkerBundle {
  readableCode: string;
  obfuscatedCode: string;
  wranglerToml: string;
  readmeMd: string;
  stats: {
    readableBytes: number;
    obfuscatedBytes: number;
    encryptedChunks: number;
    xorKeyLength: number;
  };
  sampleVerification: {
    index: number;
    encryptedBase64: string;
    decodedPreview: string;
  };
}
