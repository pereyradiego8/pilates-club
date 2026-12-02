import { canShowCatalogFixtures } from "@/lib/integration-env";
import { couponUsage } from "@/server/services/coupon-usage";
import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { discountCoupons } from "@/db/schema";
import { packDiscountArs } from "@/lib/pack-coupon";
import { getDemoState } from "@/server/demo/local-demo-store";
import { isDatabaseConfigured } from "@/server/queries/public-site";

const quote = z.object({
  code: z.string().trim().min(1),
  subtotalArs: z.number().int().nonnegative(),
});

export async function POST(request: Request) {
  const input = quote.safeParse(await request.json().catch(() => null));
  if (!input.success)
    return NextResponse.json(
      { error: "Revisá el código y el pack elegido." },
      { status: 400 },
    );
  if (!isDatabaseConfigured() && !canShowCatalogFixtures()) {
    return NextResponse.json({ error: "Catálogo temporalmente no disponible." }, { status: 503 });
  }
  const code = input.data.code.toUpperCase();
  const coupon = isDatabaseConfigured()
    ? (
        await db
          .select()
          .from(discountCoupons)
          .where(
            and(
              eq(discountCoupons.code, code),
              eq(discountCoupons.isActive, true),
            ),
          )
          .limit(1)
      )[0]
    : getDemoState().coupons.find((c) => c.code === code && c.isActive);
  if (!coupon)
    return NextResponse.json(
      { error: "El cupón no existe o no está activo." },
      { status: 404 },
    );
  try {
    const now = new Date();
    const usesCount = isDatabaseConfigured() ? (await couponUsage(db, coupon.id, now)).total : coupon.usesCount;
    const discountArs = packDiscountArs({ ...coupon, usesCount }, input.data.subtotalArs, now);
    const label =
      coupon.discountType === "PERCENTAGE"
        ? `${coupon.discountValue}% OFF`
        : `$${coupon.discountValue.toLocaleString("es-AR")} OFF`;
    return NextResponse.json({ ok: true, code, discountArs, label });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "No se pudo validar el cupón.",
      },
      { status: 400 },
    );
  }
}
