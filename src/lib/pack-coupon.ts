import type { discountCoupons } from "@/db/schema";

export const checkoutWindowMs = 10 * 60 * 1000;
type PackCoupon = Pick<
  typeof discountCoupons.$inferSelect,
  | "validFrom"
  | "validUntil"
  | "appliesTo"
  | "maxUsesTotal"
  | "usesCount"
  | "minOrderArs"
  | "discountType"
  | "discountValue"
>;

export function packDiscountArs(
  coupon: PackCoupon,
  priceArs: number,
  now = new Date(),
) {
  if (coupon.validFrom > now)
    throw new Error("El código promocional todavía no está vigente.");
  if (coupon.validUntil && coupon.validUntil < now)
    throw new Error("El código promocional ya venció.");
  if (!["PACKS", "ALL"].includes(coupon.appliesTo))
    throw new Error("El cupón no se aplica a este pack.");
  if (coupon.maxUsesTotal !== null && coupon.usesCount >= coupon.maxUsesTotal)
    throw new Error("El código promocional agotó sus usos.");
  if (priceArs < coupon.minOrderArs)
    throw new Error(
      `El cupón requiere un mínimo de $${coupon.minOrderArs.toLocaleString("es-AR")}.`,
    );
  const discount =
    coupon.discountType === "PERCENTAGE"
      ? Math.round((priceArs * coupon.discountValue) / 100)
      : coupon.discountValue;
  return Math.min(priceArs, Math.max(0, discount));
}
