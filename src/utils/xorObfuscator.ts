export function xorBase64Encode(plainText: string, key: string): string {
  const safeKey = key && key.length > 0 ? key : 'CF_TG_PROXY_KEY';
  const textBytes = new TextEncoder().encode(plainText);
  const keyBytes = new TextEncoder().encode(safeKey);
  const xored = new Uint8Array(textBytes.length);

  for (let i = 0; i < textBytes.length; i++) {
    xored[i] = textBytes[i] ^ keyBytes[i % keyBytes.length];
  }

  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < xored.length; i += chunkSize) {
    const slice = xored.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function xorBase64Decode(encodedBase64: string, key: string): string {
  const safeKey = key && key.length > 0 ? key : 'CF_TG_PROXY_KEY';
  const binary = atob(encodedBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const keyBytes = new TextEncoder().encode(safeKey);
  const plain = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    plain[i] = bytes[i] ^ keyBytes[i % keyBytes.length];
  }
  return new TextDecoder().decode(plain);
}

export interface ObfuscationResult {
  code: string;
  encryptedChunks: number;
  sampleIndex: number;
  sampleEncryptedBase64: string;
  sampleDecodedPreview: string;
}

export function createCfSafeObfuscatedBundle(
  strings: Record<string, string>,
  buildBody: (getExpr: (key: string) => string, id: (name: string) => string) => string,
  xorKey: string
): ObfuscationResult {
  const keys = Object.keys(strings);
  const encodedArray: string[] = [];
  const indexMap: Record<string, number> = {};

  keys.forEach((k, idx) => {
    indexMap[k] = idx;
    encodedArray.push(xorBase64Encode(strings[k], xorKey));
  });

  // Deterministic short hex identifier mangler
  const idMap = new Map<string, string>();
  let counter = 0x1a0;
  const id = (name: string): string => {
    if (!idMap.has(name)) {
      counter += 7;
      idMap.set(name, `_0x${counter.toString(16)}`);
    }
    return idMap.get(name)!;
  };

  const payloadVar = id('payloadTable');
  const keyVar = id('xorKeyStr');
  const cacheVar = id('decodedCache');
  const decFn = id('decodeChunk');

  const body = buildBody((k) => `${decFn}(${indexMap[k]})`, id);

  // Also obfuscate the XOR key itself by storing its UTF-8 char codes XORed with 0x5A
  const keyBytes = Array.from(new TextEncoder().encode(xorKey || 'CF_TG_PROXY_KEY')).map(
    (b) => b ^ 0x5a
  );

  const header = [
    `/* CF-Safe XOR/Base64 Obfuscated Worker */`,
    `const ${payloadVar}=${JSON.stringify(encodedArray)};`,
    `const ${keyVar}=new Uint8Array(${JSON.stringify(keyBytes)}).map(b=>b^0x5a);`,
    `const ${cacheVar}=new Map();`,
    `function ${decFn}(i){`,
    `if(${cacheVar}.has(i))return ${cacheVar}.get(i);`,
    `const b=atob(${payloadVar}[i]),u=new Uint8Array(b.length);`,
    `for(let j=0;j<b.length;j++)u[j]=b.charCodeAt(j)^${keyVar}[j%${keyVar}.length];`,
    `const s=new TextDecoder().decode(u);${cacheVar}.set(i,s);return s;`,
    `}`,
  ].join('\n');

  const compactedBody = body
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/\n{2,}/g, '\n')
    .trim();

  const sampleIdx = Math.min(2, keys.length - 1);
  const sampleB64 = encodedArray[sampleIdx] || '';
  const sampleDecoded = keys[sampleIdx] ? strings[keys[sampleIdx]].slice(0, 90) : '';

  return {
    code: `${header}\n${compactedBody}\n`,
    encryptedChunks: encodedArray.length,
    sampleIndex: sampleIdx,
    sampleEncryptedBase64: sampleB64.slice(0, 84) + (sampleB64.length > 84 ? '...' : ''),
    sampleDecodedPreview: sampleDecoded,
  };
}

export function createFullXorEnvelope(
  readableCode: string,
  xorKey: string
): ObfuscationResult {
  const safeKey = xorKey || 'CF_TG_PROXY_KEY';
  // Strip `export default` to wrap cleanly inside an async module shim
  const innerBody = readableCode.replace(/export\s+default\s*\{/, 'return {');
  const encoded = xorBase64Encode(innerBody, safeKey);
  const keyBytes = Array.from(new TextEncoder().encode(safeKey)).map((b) => b ^ 0x5a);

  const code = [
    `/* Full-Envelope XOR/Base64 Worker (Requires unsafe-eval or custom runner) */`,
    `const _0xK=new Uint8Array(${JSON.stringify(keyBytes)}).map(b=>b^0x5a);`,
    `const _0xE=${JSON.stringify(encoded)};`,
    `function _0xU(s){const b=atob(s),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i)^_0xK[i%_0xK.length];return new TextDecoder().decode(u);}`,
    `const _0xM=new Function(_0xU(_0xE))();`,
    `export default _0xM;`,
  ].join('\n');

  return {
    code,
    encryptedChunks: 1,
    sampleIndex: 0,
    sampleEncryptedBase64: encoded.slice(0, 84) + '...',
    sampleDecodedPreview: innerBody.slice(0, 90),
  };
}
