import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { discountCoupons } from "@/db/schema";
import { getDemoState } from "@/server/demo/local-demo-store";
import { isDatabaseConfigured } from "@/server/queries/public-site";

export async function POST(request: Request) {
  try {
    const { code, subtotalArs } = (await request.json()) as {
      code?: string;
      subtotalArs?: number;
    };

    const cleanCode = (code ?? "").trim().toUpperCase();
    const baseAmount = Number(subtotalArs ?? 0);

    if (!cleanCode) {
      return NextResponse.json({ error: "Ingresá un código." }, { status: 400 });
    }

    if (!isDatabaseConfigured()) {
      const demo = getDemoState();
      const found = demo.coupons.find(
        (c) => c.code === cleanCode && c.isActive
      );
      if (!found) {
        return NextResponse.json(
          { error: "El cupón no existe o no está activo." },
          { status: 404 }
        );
      }
      if (baseAmount < found.minOrderArs) {
        return NextResponse.json(
          {
            error: `Este cupón requiere una compra mínima de $${found.minOrderArs.toLocaleString("es-AR")}.`,
          },
          { status: 400 }
        );
      }
      const discountArs =
        found.discountType === "PERCENTAGE"
          ? Math.round((baseAmount * found.discountValue) / 100)
          : Math.min(baseAmount, found.discountValue);

      return NextResponse.json({
        ok: true,
        code: found.code,
        discountArs,
        label:
          found.discountType === "PERCENTAGE"
            ? `${found.discountValue}% OFF`
            : `$${found.discountValue.toLocaleString("es-AR")} OFF`,
      });
    }

    const [coupon] = await db
      .select()
      .from(discountCoupons)
      .where(
        and(
          eq(discountCoupons.code, cleanCode),
          eq(discountCoupons.isActive, true)
        )
      );

    if (!coupon) {
      return NextResponse.json(
        { error: "El código ingresado no es válido." },
        { status: 404 }
      );
    }
    if (coupon.validUntil && coupon.validUntil < new Date()) {
      return NextResponse.json(
        { error: "Este código promocional ya venció." },
        { status: 400 }
      );
    }
    if (coupon.maxUsesTotal && coupon.usesCount >= coupon.maxUsesTotal) {
      return NextResponse.json(
        { error: "Este código alcanzó su límite de usos disponibles." },
        { status: 400 }
      );
    }
    if (baseAmount < coupon.minOrderArs) {
      return NextResponse.json(
        {
          error: `Requiere un monto mínimo de $${coupon.minOrderArs.toLocaleString("es-AR")}.`,
        },
        { status: 400 }
      );
    }

    const discountArs =
      coupon.discountType === "PERCENTAGE"
        ? Math.round((baseAmount * coupon.discountValue) / 100)
        : Math.min(baseAmount, coupon.discountValue);

    return NextResponse.json({
      ok: true,
      code: coupon.code,
      discountArs,
      label:
        coupon.discountType === "PERCENTAGE"
          ? `${coupon.discountValue}% OFF`
          : `$${coupon.discountValue.toLocaleString("es-AR")} OFF`,
    });
  } catch {
    return NextResponse.json(
      { error: "No se pudo validar el cupón." },
      { status: 400 }
    );
  }
}