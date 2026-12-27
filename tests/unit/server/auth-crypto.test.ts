import { describe, expect, it } from 'vitest';
import {
  generateSessionToken,
  hashSessionToken,
  signSessionCookie,
  verifySessionCookie,
} from '../../../src/server/auth/crypto';

describe('Criptografia Web Crypto de sessao (MOD-001)', () => {
  const secret = 'test-secret-for-unit-suite-with-sufficient-entropy-32b';

  it('gera tokens unicos e hash SHA-256 deterministico de 64 caracteres hex', async () => {
    const tokenA = generateSessionToken();
    const tokenB = generateSessionToken();

    expect(tokenA).not.toBe(tokenB);
    expect(tokenA.length).toBeGreaterThanOrEqual(40);

    const hash1 = await hashSessionToken(tokenA);
    const hash2 = await hashSessionToken(tokenA);
    expect(hash1).toBe(hash2);
    expect(hash1).toMatch(/^[0-9a-f]{64}$/);
  });

  it('assina e verifica cookie de sessao rejeitando adulteracoes', async () => {
    const token = generateSessionToken();
    const signed = await signSessionCookie(token, secret);

    expect(await verifySessionCookie(signed, secret)).toBe(token);
    expect(await verifySessionCookie(`${signed}a`, secret)).toBeNull();
    expect(await verifySessionCookie(`tampered.${signed.split('.')[1]}`, secret)).toBeNull();
    expect(await verifySessionCookie(signed, 'different-secret-value-32-bytes!!')).toBeNull();
    expect(await verifySessionCookie('sem-separador', secret)).toBeNull();
    expect(await verifySessionCookie(undefined, secret)).toBeNull();
  });
});
