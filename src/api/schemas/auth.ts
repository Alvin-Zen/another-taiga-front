import { z } from 'zod';
import { TaigaIdSchema } from './common';

/**
 * Token pair returned by `POST /api/v1/auth/refresh`.
 */
export const AuthTokensSchema = z
  .object({
    auth_token: z.string().min(1),
    refresh: z.string().min(1),
  })
  .passthrough();

export type AuthTokens = z.infer<typeof AuthTokensSchema>;

/**
 * User profile returned by `/api/v1/users/me` or embedded in auth responses.
 */
export const UserSchema = z
  .object({
    id: TaigaIdSchema,
    username: z.string(),
    full_name: z.string().optional(),
    full_name_display: z.string().optional(),
    email: z.string().optional(),
    photo: z.string().nullable().optional(),
    big_photo: z.string().nullable().optional(),
    gravatar_id: z.string().optional(),
    color: z.string().optional(),
    bio: z.string().optional(),
    lang: z.string().optional(),
    theme: z.string().optional(),
    is_active: z.boolean().optional(),
    roles: z.array(z.string()).optional(),
  })
  .passthrough();

export type User = z.infer<typeof UserSchema>;
