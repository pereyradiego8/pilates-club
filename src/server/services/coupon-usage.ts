import { checkoutWindowMs } from "@/lib/pack-coupon";
import { sql } from "drizzle-orm";
import { db, type DbTransaction } from "@/db";
import { discountCoupons, orders } from "@/db/schema";


export const approvedCouponUses = sql<number>`(
  SELECT count(*)::int FROM orders
  WHERE orders.coupon_id = discount_coupons.id AND orders.payment_status = 'APPROVED'
)`;

export async function couponUsage(
  query: typeof db | DbTransaction,
  couponId: string,
  now: Date,
  userId?: string,
  excludeOrderId?: string,
) {
  const cutoff = new Date(now.getTime() - checkoutWindowMs);
  const [usage] = await query
    .select({
      total: sql<number>`count(*)::int`,
      personal: sql<number>`count(*) FILTER (WHERE ${orders.userId} = ${userId ?? null}::uuid)::int`,
    })
    .from(orders)
    .where(sql`
      ${orders.couponId} = ${couponId}::uuid
      AND ${orders.id} IS DISTINCT FROM ${excludeOrderId ?? null}::uuid
      AND (
        ${orders.paymentStatus} IN ('APPROVED', 'UNDER_REVIEW')
        OR (${orders.paymentStatus} = 'PENDING' AND ${orders.createdAt} > ${cutoff.toISOString()}::timestamptz)
      )
    `);
  return usage;
}

export class CouponCapacityError extends Error {}

export function assertCouponCapacity(
  coupon: Pick<typeof discountCoupons.$inferSelect, "maxUsesTotal" | "maxUsesPerUser">,
  usage: Awaited<ReturnType<typeof couponUsage>>,
) {
  if (coupon.maxUsesTotal !== null && usage.total >= coupon.maxUsesTotal) {
    throw new CouponCapacityError("El código promocional alcanzó su límite de usos.");
  }
  if (usage.personal >= coupon.maxUsesPerUser) {
    throw new CouponCapacityError("Ya alcanzaste el límite de usos de este cupón.");
  }
}
