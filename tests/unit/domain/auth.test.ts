import { describe, expect, it } from 'vitest';
import { isEmailAllowed, normalizeEmail, sanitizeReturnToPath } from '../../../src/domain/auth';

describe('Regras puras de autenticacao e allowlist (REQ-001)', () => {
  it('normaliza e-mails removendo espacos e convertendo para minusculas', () => {
    expect(normalizeEmail('  Titular@Canario.App  ')).toBe('titular@canario.app');
  });

  it('permite apenas o e-mail exato da allowlist com emailVerified=true', () => {
    expect(isEmailAllowed('Titular@Canario.App', 'titular@canario.app', true)).toBe(true);
    expect(isEmailAllowed('outro@canario.app', 'titular@canario.app', true)).toBe(false);
    expect(isEmailAllowed('titular@canario.app', 'titular@canario.app', false)).toBe(false);
    expect(isEmailAllowed('', 'titular@canario.app', true)).toBe(false);
    expect(isEmailAllowed('titular@canario.app', '   ', true)).toBe(false);
    expect(isEmailAllowed(null, 'titular@canario.app', true)).toBe(false);
  });

  it('sanitiza returnTo bloqueando open redirects e loops', () => {
    expect(sanitizeReturnToPath('/configuracoes')).toBe('/configuracoes');
    expect(sanitizeReturnToPath('/extrato?month=2026-12')).toBe('/extrato?month=2026-12');
    expect(sanitizeReturnToPath('https://evil.example/steal')).toBe('/painel');
    expect(sanitizeReturnToPath('//evil.example/steal')).toBe('/painel');
    expect(sanitizeReturnToPath('/\\evil.example')).toBe('/painel');
    expect(sanitizeReturnToPath('/entrar')).toBe('/painel');
    expect(sanitizeReturnToPath('/entrar?error=UNAUTHORIZED')).toBe('/painel');
    expect(sanitizeReturnToPath('/api/v1/me')).toBe('/painel');
    expect(sanitizeReturnToPath(undefined)).toBe('/painel');
  });
});
