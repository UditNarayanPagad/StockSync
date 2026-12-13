import { z } from "zod";
export const warehouses = ["Mumbai", "Delhi", "Bengaluru"] as const;
const count = z.int().min(0).max(1000000);
export const product = z.strictObject({
  name: z.string().trim().min(1).max(80),
  sku: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{1,32}$/),
  warehouse: z.enum(warehouses),
  quantity: count,
  minimum: count,
});
export type Item = z.infer<typeof product> & { _id: string };
export const adjustment = z.strictObject({
  delta: z
    .int()
    .min(-1000000)
    .max(1000000)
    .refine((n) => n !== 0),
});
