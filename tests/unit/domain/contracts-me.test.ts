import { describe, expect, it } from 'vitest';
import {
  idempotencyKeySchema,
  updatePreferencesSchema,
} from '../../../src/domain/contracts/me';

describe('Contratos Zod de MOD-001 (/api/v1/me/preferences e Idempotency-Key)', () => {
  it('valida Idempotency-Key estritamente como UUID v4', () => {
    expect(
      idempotencyKeySchema.safeParse('550e8400-e29b-41d4-a716-446655440000').success,
    ).toBe(true);
    expect(
      idempotencyKeySchema.safeParse('550e8400-e29b-11d4-a716-446655440000').success,
    ).toBe(false);
    expect(idempotencyKeySchema.safeParse('not-a-uuid').success).toBe(false);
    expect(idempotencyKeySchema.safeParse('').success).toBe(false);
  });

  it('aceita preferencias enxutas validas e normaliza businessDisplayName vazio para null', () => {
    const parsed = updatePreferencesSchema.parse({
      name: '  Alexandre  ',
      businessModeEnabled: true,
      businessDisplayName: '   ',
      emergencyCostOverrideCents: 450000,
    });

    expect(parsed).toEqual({
      name: 'Alexandre',
      businessModeEnabled: true,
      businessDisplayName: null,
      emergencyCostOverrideCents: 450000,
    });
  });

  it('rejeita payload vazio, centavos fracionarios ou campos legados descartados (REQ-002)', () => {
    expect(updatePreferencesSchema.safeParse({}).success).toBe(false);
    expect(
      updatePreferencesSchema.safeParse({ emergencyCostOverrideCents: 100.5 }).success,
    ).toBe(false);
    expect(
      updatePreferencesSchema.safeParse({ emergencyCostOverrideCents: -1 }).success,
    ).toBe(false);
    expect(
      updatePreferencesSchema.safeParse({
        businessModeEnabled: true,
        pixKey: 'chave-legada',
      }).success,
    ).toBe(false);
    expect(
      updatePreferencesSchema.safeParse({
        businessModeEnabled: true,
        businessSegment: 'barbearia',
      }).success,
    ).toBe(false);
  });
});
