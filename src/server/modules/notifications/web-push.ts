import type { VapidConfig } from '../../env';

export interface PushSubscriptionTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface WebPushPayload {
  title: string;
  body: string;
  targetRoute: string;
  tag?: string;
  alertType?: string;
}

export interface WebPushSendResult {
  ok: boolean;
  status: number;
  gone: boolean;
  errorMessage?: string;
}

export type FetchLike = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

const TEXT_ENCODER = new TextEncoder();
const RECORD_SIZE_BYTES = 4096;
const VAPID_EXPIRATION_SECONDS = 12 * 60 * 60;

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(input: string): Uint8Array<ArrayBuffer> {
  const normalized = input.trim().replace(/-/g, '+').replace(/_/g, '/');
  const padding = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  const binary = atob(normalized + padding);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function concatBytes(...chunks: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const totalLength = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  const buffer = new ArrayBuffer(totalLength);
  const result = new Uint8Array(buffer);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

function toArrayBufferView(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new ArrayBuffer(bytes.byteLength);
  const view = new Uint8Array(copy);
  view.set(bytes);
  return view;
}

async function hmacSha256(
  keyBytes: Uint8Array,
  data: Uint8Array,
): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey(
    'raw',
    toArrayBufferView(keyBytes),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, toArrayBufferView(data));
  return new Uint8Array(signature);
}

/**
 * HKDF-Extract + HKDF-Expand (RFC 5869) sobre HMAC-SHA-256 via Web Crypto nativa.
 * Suporta saidas de ate 32 bytes (suficiente para RFC 8291: IKM=32, CEK=16, NONCE=12).
 */
async function hkdfExtract(
  salt: Uint8Array,
  ikm: Uint8Array,
): Promise<Uint8Array<ArrayBuffer>> {
  return hmacSha256(salt, ikm);
}

async function hkdfExpand(
  prk: Uint8Array,
  info: Uint8Array,
  length: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const t1 = await hmacSha256(prk, concatBytes(info, new Uint8Array([1])));
  return toArrayBufferView(t1.subarray(0, length));
}

/**
 * Gera par de chaves VAPID P-256 (publicKey 65B uncompressed + privateKey 32B raw, ambos base64url).
 */
export async function generateVapidKeyPair(): Promise<{
  publicKey: string;
  privateKey: string;
}> {
  const keyPair = (await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair;

  const jwk = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
  if (!jwk.x || !jwk.y || !jwk.d) {
    throw new Error('Falha ao exportar par de chaves VAPID P-256.');
  }

  const xBytes = base64UrlToBytes(jwk.x);
  const yBytes = base64UrlToBytes(jwk.y);
  const rawPublic = concatBytes(new Uint8Array([0x04]), xBytes, yBytes);

  return {
    publicKey: bytesToBase64Url(rawPublic),
    privateKey: jwk.d,
  };
}

/**
 * Importa chave privada VAPID P-256 a partir de publicKey (65B uncompressed base64url) + privateKey (32B raw base64url).
 */
async function importVapidPrivateKey(
  publicKeyBase64Url: string,
  privateKeyBase64Url: string,
): Promise<CryptoKey> {
  const publicBytes = base64UrlToBytes(publicKeyBase64Url);
  if (publicBytes.byteLength !== 65 || publicBytes[0] !== 0x04) {
    throw new Error('Chave publica VAPID deve ser um ponto P-256 nao comprimido de 65 bytes.');
  }

  const x = bytesToBase64Url(publicBytes.subarray(1, 33));
  const y = bytesToBase64Url(publicBytes.subarray(33, 65));

  return crypto.subtle.importKey(
    'jwk',
    {
      kty: 'EC',
      crv: 'P-256',
      x,
      y,
      d: privateKeyBase64Url.trim(),
      ext: false,
    },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
}

/**
 * Cria o token JWT VAPID (RFC 8292, ES256) e o header Authorization correspondente.
 */
export async function buildVapidAuthorizationHeader(params: {
  endpoint: string;
  vapid: VapidConfig;
  now?: Date;
}): Promise<{ jwt: string; authorizationHeader: string }> {
  const url = new URL(params.endpoint);
  const audience = url.origin;
  const nowSec = Math.floor((params.now ?? new Date()).getTime() / 1000);
  const exp = nowSec + VAPID_EXPIRATION_SECONDS;

  const headerEncoded = bytesToBase64Url(
    TEXT_ENCODER.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })),
  );
  const payloadEncoded = bytesToBase64Url(
    TEXT_ENCODER.encode(JSON.stringify({ aud: audience, exp, sub: params.vapid.subject })),
  );
  const signingInput = `${headerEncoded}.${payloadEncoded}`;

  const privateKey = await importVapidPrivateKey(params.vapid.publicKey, params.vapid.privateKey);
  const signatureBuffer = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    privateKey,
    toArrayBufferView(TEXT_ENCODER.encode(signingInput)),
  );
  const signatureEncoded = bytesToBase64Url(new Uint8Array(signatureBuffer));
  const jwt = `${signingInput}.${signatureEncoded}`;

  return {
    jwt,
    authorizationHeader: `vapid t=${jwt}, k=${params.vapid.publicKey}`,
  };
}

/**
 * Criptografa payload Web Push conforme RFC 8291 (aes128gcm) + RFC 8188 usando exclusivamente crypto.subtle.
 */
export async function encryptWebPushPayload(params: {
  payload: Uint8Array;
  p256dhBase64Url: string;
  authBase64Url: string;
}): Promise<Uint8Array<ArrayBuffer>> {
  const uaPublicBytes = base64UrlToBytes(params.p256dhBase64Url);
  if (uaPublicBytes.byteLength !== 65 || uaPublicBytes[0] !== 0x04) {
    throw new Error('Chave p256dh da assinatura push invalida.');
  }
  const authSecretBytes = base64UrlToBytes(params.authBase64Url);
  if (authSecretBytes.byteLength !== 16) {
    throw new Error('Segredo auth da assinatura push deve ter 16 bytes.');
  }

  // 1. Par de chaves efemero ECDH P-256 do servidor (AS)
  const asKeyPair = (await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  )) as CryptoKeyPair;

  const asPublicBytes = new Uint8Array(
    await crypto.subtle.exportKey('raw', asKeyPair.publicKey),
  );

  // 2. Segredo compartilhado ECDH
  const uaPublicKey = await crypto.subtle.importKey(
    'raw',
    uaPublicBytes,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );
  const sharedSecretBits = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: uaPublicKey },
    asKeyPair.privateKey,
    256,
  );
  const ecdhSecret = new Uint8Array(sharedSecretBits);

  // 3. Derivacao IKM (RFC 8291 Secao 3.3)
  const prkKey = await hkdfExtract(authSecretBytes, ecdhSecret);
  const keyInfo = concatBytes(
    TEXT_ENCODER.encode('WebPush: info\0'),
    uaPublicBytes,
    asPublicBytes,
  );
  const ikm = await hkdfExpand(prkKey, keyInfo, 32);

  // 4. Salt aleatorio (16B) + derivacao CEK (16B) e NONCE (12B) (RFC 8291 Secao 3.4)
  const saltBuffer = new ArrayBuffer(16);
  const salt = new Uint8Array(saltBuffer);
  crypto.getRandomValues(salt);

  const prk = await hkdfExtract(salt, ikm);
  const cek = await hkdfExpand(prk, TEXT_ENCODER.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdfExpand(prk, TEXT_ENCODER.encode('Content-Encoding: nonce\0'), 12);

  // 5. Cifragem AES-128-GCM com delimitador 0x02 de registro final (RFC 8188)
  const aesKey = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, [
    'encrypt',
  ]);
  const paddedPlaintext = concatBytes(params.payload, new Uint8Array([0x02]));
  const ciphertextBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce, tagLength: 128 },
    aesKey,
    paddedPlaintext,
  );
  const ciphertext = new Uint8Array(ciphertextBuffer);

  // 6. Header RFC 8188: salt (16) || rs (4 BE) || idlen (1 = 65) || as_public (65) || ciphertext
  const rsBuffer = new ArrayBuffer(4);
  new DataView(rsBuffer).setUint32(0, RECORD_SIZE_BYTES, false);
  const rsBytes = new Uint8Array(rsBuffer);
  const idLenBytes = new Uint8Array([asPublicBytes.byteLength]);

  return concatBytes(salt, rsBytes, idLenBytes, asPublicBytes, ciphertext);
}

/**
 * Envia uma notificacao Web Push assinada com VAPID e cifrada em aes128gcm (RFC 8291).
 */
export async function sendWebPushNotification(params: {
  subscription: PushSubscriptionTarget;
  payload: WebPushPayload;
  vapid: VapidConfig;
  now?: Date;
  ttlSeconds?: number;
  fetchImpl?: FetchLike;
}): Promise<WebPushSendResult> {
  const fetchFn = params.fetchImpl ?? fetch;

  try {
    const plaintext = TEXT_ENCODER.encode(JSON.stringify(params.payload));
    const [encryptedBody, { authorizationHeader }] = await Promise.all([
      encryptWebPushPayload({
        payload: plaintext,
        p256dhBase64Url: params.subscription.p256dh,
        authBase64Url: params.subscription.auth,
      }),
      buildVapidAuthorizationHeader({
        endpoint: params.subscription.endpoint,
        vapid: params.vapid,
        now: params.now,
      }),
    ]);

    const response = await fetchFn(params.subscription.endpoint, {
      method: 'POST',
      headers: {
        Authorization: authorizationHeader,
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(params.ttlSeconds ?? 86400),
        Urgency: 'normal',
      },
      body: encryptedBody,
    });

    const gone = response.status === 404 || response.status === 410;
    return {
      ok: response.ok,
      status: response.status,
      gone,
      errorMessage: response.ok ? undefined : `Push service retornou HTTP ${response.status}.`,
    };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      gone: false,
      errorMessage: error instanceof Error ? error.message : 'Falha de rede ao enviar Web Push.',
    };
  }
}
