import { z } from 'zod';
import { API_ERROR_CODES } from './error-codes.js';

export const apiErrorSchema = z.object({
  code: z.enum(API_ERROR_CODES),
  // Seconds before the action can be retried (rate_limited, locked).
  retryAfter: z.number().int().nonnegative().optional(),
});
export type ApiErrorBody = z.infer<typeof apiErrorSchema>;
