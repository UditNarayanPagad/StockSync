import { z } from "zod";
export const label = z.string().trim().min(1).max(80);
const count = z.int().min(0).max(1000000);
const price = z
  .number()
  .min(0)
  .max(1000000)
  .transform((n) => Math.round(n * 100) / 100);
export const product = z.object({
  name: label,
  sku: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{1,32}$/),
  warehouse: label,
  quantity: count,
  minimum: count,
  category: label.default("General"),
  cost: price.default(0),
  price: price.default(0),
});
export const kinds = ["Purchase", "Sale", "Transfer"] as const;
export const order = z.object({
  kind: z.enum(kinds),
  partner: label,
  warehouse: label,
  lines: z
    .array(
      z.object({ sku: label, units: count.min(1), rate: price.default(0) }),
    )
    .min(1)
    .max(50),
  tax: z.number().min(0).max(100).default(0),
  discount: z.number().min(0).max(100).default(0),
});
export const directory = z.object({
  kind: z.enum(["Supplier", "Customer", "Warehouse"]),
  name: label,
  contact: z.string().max(150).default(""),
});
export type Product = z.output<typeof product>;
export type Order = z.output<typeof order> & {
  status: string;
  paid: boolean;
  createdAt: Date;
  received: number[];
  creator: string;
};
