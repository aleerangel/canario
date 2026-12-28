import { describe, expect, it } from 'vitest';
import {
  base64UrlToBytes,
  buildVapidAuthorizationHeader,
  bytesToBase64Url,
  encryptWebPushPayload,
  generateVapidKeyPair,
  sendWebPushNotification,
} from '../../../src/server/modules/notifications/web-push';

const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder();

async function hmacSha256(key: Uint8Array, data: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const keyCopy = new ArrayBuffer(key.byteLength);
  new Uint8Array(keyCopy).set(key);
  const dataCopy = new ArrayBuffer(data.byteLength);
  new Uint8Array(dataCopy).set(data);
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyCopy,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, dataCopy));
}

function concatBytes(...chunks: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const buf = new ArrayBuffer(total);
  const out = new Uint8Array(buf);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

describe('server/modules/notifications/web-push (Web Crypto VAPID + RFC 8291)', () => {
  it('gera chaves VAPID P-256 e assina JWT ES256 verificavel via crypto.subtle', async () => {
    const vapidPair = await generateVapidKeyPair();
    const publicBytes = base64UrlToBytes(vapidPair.publicKey);
    expect(publicBytes.byteLength).toBe(65);
    expect(publicBytes[0]).toBe(0x04);

    const { jwt, authorizationHeader } = await buildVapidAuthorizationHeader({
      endpoint: 'https://web.push.apple.com/QHx-endpoint-teste',
      vapid: {
        publicKey: vapidPair.publicKey,
        privateKey: vapidPair.privateKey,
        subject: 'mailto:titular@canario.test',
      },
      now: new Date('2026-12-28T11:00:00.000Z'),
    });

    expect(authorizationHeader).toBe(`vapid t=${jwt}, k=${vapidPair.publicKey}`);

    const [headerB64, payloadB64, sigB64] = jwt.split('.');
    expect(headerB64 && payloadB64 && sigB64).toBeTruthy();

    const header = JSON.parse(TEXT_DECODER.decode(base64UrlToBytes(headerB64!))) as {
      typ: string;
      alg: string;
    };
    const payload = JSON.parse(TEXT_DECODER.decode(base64UrlToBytes(payloadB64!))) as {
      aud: string;
      sub: string;
      exp: number;
    };
    expect(header).toEqual({ typ: 'JWT', alg: 'ES256' });
    expect(payload.aud).toBe('https://web.push.apple.com');
    expect(payload.sub).toBe('mailto:titular@canario.test');
    expect(payload.exp).toBe(Math.floor(Date.parse('2026-12-28T23:00:00.000Z') / 1000));

    // Verifica assinatura ECDSA P-256 com a chave publica VAPID
    const verifyKey = await crypto.subtle.importKey(
      'raw',
      publicBytes,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify'],
    );
    const signingInput = TEXT_ENCODER.encode(`${headerB64}.${payloadB64}`);
    const sigBytes = base64UrlToBytes(sigB64!);
    const valid = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      verifyKey,
      sigBytes,
      signingInput,
    );
    expect(valid).toBe(true);
  });

  it('criptografa payload RFC 8291 (aes128gcm) decifravel pelo assinante com ECDH + AES-128-GCM', async () => {
    // Simula dispositivo assinante (UA)
    const uaKeyPair = (await crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveBits'],
    )) as CryptoKeyPair;
    const uaPublicRaw = new Uint8Array(await crypto.subtle.exportKey('raw', uaKeyPair.publicKey));
    const authSecret = new Uint8Array(16);
    crypto.getRandomValues(authSecret);

    const originalMessage = JSON.stringify({
      title: 'Fatura vence hoje',
      body: 'R$ 1.250,00 no Cartao Black',
      targetRoute: '/carteira/cartoes',
    });

    const encrypted = await encryptWebPushPayload({
      payload: TEXT_ENCODER.encode(originalMessage),
      p256dhBase64Url: bytesToBase64Url(uaPublicRaw),
      authBase64Url: bytesToBase64Url(authSecret),
    });

    // Header RFC 8188: 16B salt + 4B rs + 1B idlen(65) + 65B asPublic = 86 bytes
    expect(encrypted.byteLength).toBeGreaterThan(86 + 16);
    const salt = encrypted.subarray(0, 16);
    const rs = new DataView(encrypted.buffer, encrypted.byteOffset + 16, 4).getUint32(0, false);
    const idLen = encrypted[20];
    expect(rs).toBe(4096);
    expect(idLen).toBe(65);
    const asPublicRaw = encrypted.subarray(21, 86);
    const ciphertext = encrypted.subarray(86);

    // Descriptografia do lado do cliente (UA) seguindo RFC 8291
    const asPublicCopy = new ArrayBuffer(asPublicRaw.byteLength);
    new Uint8Array(asPublicCopy).set(asPublicRaw);
    const asPublicKey = await crypto.subtle.importKey(
      'raw',
      asPublicCopy,
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      [],
    );
    const ecdhSecret = new Uint8Array(
      await crypto.subtle.deriveBits(
        { name: 'ECDH', public: asPublicKey },
        uaKeyPair.privateKey,
        256,
      ),
    );
    const prkKey = await hmacSha256(authSecret, ecdhSecret);
    const keyInfo = concatBytes(TEXT_ENCODER.encode('WebPush: info\0'), uaPublicRaw, asPublicRaw);
    const ikm = (await hmacSha256(prkKey, concatBytes(keyInfo, new Uint8Array([1])))).subarray(
      0,
      32,
    );
    const prk = await hmacSha256(salt, ikm);
    const cek = (
      await hmacSha256(
        prk,
        concatBytes(TEXT_ENCODER.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])),
      )
    ).subarray(0, 16);
    const nonce = (
      await hmacSha256(
        prk,
        concatBytes(TEXT_ENCODER.encode('Content-Encoding: nonce\0'), new Uint8Array([1])),
      )
    ).subarray(0, 12);

    const cekCopy = new ArrayBuffer(16);
    new Uint8Array(cekCopy).set(cek);
    const nonceCopy = new ArrayBuffer(12);
    new Uint8Array(nonceCopy).set(nonce);
    const ctCopy = new ArrayBuffer(ciphertext.byteLength);
    new Uint8Array(ctCopy).set(ciphertext);

    const aesKey = await crypto.subtle.importKey('raw', cekCopy, { name: 'AES-GCM' }, false, [
      'decrypt',
    ]);
    const decryptedWithDelimiter = new Uint8Array(
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonceCopy, tagLength: 128 }, aesKey, ctCopy),
    );
    expect(decryptedWithDelimiter[decryptedWithDelimiter.length - 1]).toBe(0x02);
    const decrypted = TEXT_DECODER.decode(
      decryptedWithDelimiter.subarray(0, decryptedWithDelimiter.length - 1),
    );
    expect(decrypted).toBe(originalMessage);
  });

  it('envia Web Push com headers corretos e sinaliza gone=true para 404/410', async () => {
    const vapidPair = await generateVapidKeyPair();
    const uaKeyPair = (await crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveBits'],
    )) as CryptoKeyPair;
    const uaPublicRaw = new Uint8Array(await crypto.subtle.exportKey('raw', uaKeyPair.publicKey));
    const authSecret = new Uint8Array(16);
    crypto.getRandomValues(authSecret);

    let capturedHeaders: Record<string, string> = {};
    const okResult = await sendWebPushNotification({
      subscription: {
        endpoint: 'https://fcm.googleapis.com/fcm/send/device-1',
        p256dh: bytesToBase64Url(uaPublicRaw),
        auth: bytesToBase64Url(authSecret),
      },
      payload: {
        title: 'Teste',
        body: 'Corpo',
        targetRoute: '/notificacoes',
      },
      vapid: {
        publicKey: vapidPair.publicKey,
        privateKey: vapidPair.privateKey,
        subject: 'mailto:titular@canario.test',
      },
      fetchImpl: async (_url, init) => {
        capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
        return new Response(null, { status: 201 });
      },
    });

    expect(okResult).toEqual({ ok: true, status: 201, gone: false, errorMessage: undefined });
    expect(capturedHeaders['Content-Encoding']).toBe('aes128gcm');
    expect(capturedHeaders.Authorization).toMatch(/^vapid t=.+, k=.+$/);

    const goneResult = await sendWebPushNotification({
      subscription: {
        endpoint: 'https://fcm.googleapis.com/fcm/send/device-expired',
        p256dh: bytesToBase64Url(uaPublicRaw),
        auth: bytesToBase64Url(authSecret),
      },
      payload: {
        title: 'Teste',
        body: 'Corpo',
        targetRoute: '/notificacoes',
      },
      vapid: {
        publicKey: vapidPair.publicKey,
        privateKey: vapidPair.privateKey,
        subject: 'mailto:titular@canario.test',
      },
      fetchImpl: async () => new Response(null, { status: 410 }),
    });

    expect(goneResult.ok).toBe(false);
    expect(goneResult.status).toBe(410);
    expect(goneResult.gone).toBe(true);
  });
});
