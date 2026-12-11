import { z } from 'zod';

// Optional text keeps legacy records readable without inventing a mechanism.
export const decisionMechanismSchema = z.object({
  kind: z.string(),
  title: z.string().min(1).optional(),
  how: z.string().min(1).optional(),
  passed: z.string().min(1).optional(),
  recordedAt: z
    .array(z.object({ label: z.string(), url: z.string() }))
    .optional(),
});
export const decisionFigureSchema = z.object({
  metric: z.string(),
  value: z.union([z.string(), z.number().finite().nonnegative()]),
  sourceName: z.string(),
  url: z.string(),
  readAt: z.string(),
});
export type DecisionMechanism = z.infer<typeof decisionMechanismSchema>;
export type DecisionFigure = z.infer<typeof decisionFigureSchema>;
