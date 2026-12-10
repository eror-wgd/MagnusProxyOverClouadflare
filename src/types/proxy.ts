export type AddressMode = 'ipv4' | 'ipv6' | 'dual';

export type SecretType = 'standard' | 'dd' | 'ee';

export type ObfuscationMode = 'cf-safe' | 'full-xor';

export interface ProxyConfig {
  proxyName: string;
  addressMode: AddressMode;
  ipv4Address: string;
  ipv6Address: string;
  port: number;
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

export interface WorkerHistoryEntry {
  id: string;
  savedAt: string;
  name: string;
  addressMode: AddressMode;
  ipv4: string;
  ipv6: string;
  port: number;
  secret: string;
  secretType: SecretType;
  fakeTlsDomain: string;
  cfAccountId?: string;
  cfKvNamespaceId?: string;
  cfWorkerName?: string;
}

export interface GeneratedWorkerBundle {
  readableCode: string;
  obfuscatedCode: string;
  wranglerToml: string;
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
