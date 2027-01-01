import { z } from 'zod';

/**
 * Shared primitive schemas for Taiga 6 `/api/v1/` boundary payloads.
 * Object schemas use `.passthrough()` so additive backend fields across Taiga 6.x
 * versions never break runtime parsing.
 */
export const TaigaIdSchema = z.number().int().nonnegative();

export const TaigaTagSchema = z.tuple([z.string(), z.string().nullable()]);

export const TaigaTagsSchema = z.array(TaigaTagSchema).default([]);

export const TaigaEntityRefSchema = z
  .object({
    id: TaigaIdSchema,
    name: z.string().optional(),
    slug: z.string().optional(),
    color: z.string().nullable().optional(),
    is_closed: z.boolean().optional(),
  })
  .passthrough();

export const TaigaStatusExtraInfoSchema = z
  .object({
    id: TaigaIdSchema.optional(),
    name: z.string().optional(),
    slug: z.string().optional(),
    color: z.string().nullable().optional(),
    is_closed: z.boolean().optional(),
  })
  .passthrough();

export const TaigaUserExtraInfoSchema = z
  .object({
    username: z.string(),
    full_name_display: z.string().optional(),
    photo: z.string().nullable().optional(),
    big_photo: z.string().nullable().optional(),
    gravatar_id: z.string().optional(),
    is_active: z.boolean().optional(),
  })
  .passthrough();

export type TaigaId = z.infer<typeof TaigaIdSchema>;
export type TaigaTag = z.infer<typeof TaigaTagSchema>;
export type TaigaEntityRef = z.infer<typeof TaigaEntityRefSchema>;
export type TaigaStatusExtraInfo = z.infer<typeof TaigaStatusExtraInfoSchema>;
export type TaigaUserExtraInfo = z.infer<typeof TaigaUserExtraInfoSchema>;
