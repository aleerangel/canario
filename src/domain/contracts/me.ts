import { z } from 'zod';
import { nonNegativeCentsSchema } from '../money';

const UUID_V4_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const idempotencyKeySchema = z
  .string()
  .trim()
  .regex(UUID_V4_REGEX, 'Header Idempotency-Key deve ser um UUID v4 valido.');

export const userProfileSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  name: z.string().min(1).max(120),
  businessModeEnabled: z.boolean(),
  businessDisplayName: z.string().min(1).max(120).nullable(),
  emergencyCostOverrideCents: nonNegativeCentsSchema.nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type UserProfile = z.infer<typeof userProfileSchema>;

export const meResponseSchema = z.object({
  user: userProfileSchema,
});

export type MeResponse = z.infer<typeof meResponseSchema>;

export const updatePreferencesSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Nome nao pode ficar vazio.')
      .max(120, 'Nome deve ter no maximo 120 caracteres.')
      .optional(),
    businessModeEnabled: z.boolean().optional(),
    businessDisplayName: z
      .string()
      .trim()
      .max(120, 'Nome comercial deve ter no maximo 120 caracteres.')
      .transform((value) => (value.length === 0 ? null : value))
      .nullable()
      .optional(),
    emergencyCostOverrideCents: nonNegativeCentsSchema.nullable().optional(),
  })
  .strict()
  .refine(
    (payload) =>
      payload.name !== undefined ||
      payload.businessModeEnabled !== undefined ||
      payload.businessDisplayName !== undefined ||
      payload.emergencyCostOverrideCents !== undefined,
    {
      message: 'Informe ao menos uma preferencia para atualizar.',
    },
  );

export type UpdatePreferencesInput = z.infer<typeof updatePreferencesSchema>;

export const healthResponseSchema = z.object({
  status: z.literal('ok'),
  service: z.literal('canario'),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
