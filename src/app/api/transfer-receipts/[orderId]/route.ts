import { and, eq, exists, inArray, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { orders, transferReceipts, users } from "@/db/schema";
import { transferReceiptExtensions, type TransferReceiptType } from "@/lib/transfer-receipt";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isDatabaseConfigured } from "@/server/queries/public-site";

const privateHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function GET(_request: Request, { params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  if (!z.string().uuid().safeParse(orderId).success || !isDatabaseConfigured()) {
    return new Response(null, { status: 404, headers: privateHeaders });
  }

  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new Response(null, { status: 401, headers: privateHeaders });

  const staff = db.select({ id: users.id }).from(users)
    .where(and(eq(users.id, user.id), inArray(users.role, ["ADMIN", "STAFF"])));
  const [receipt] = await db.select({ contents: transferReceipts.contents, contentType: transferReceipts.contentType })
    .from(transferReceipts)
    .innerJoin(orders, eq(orders.id, transferReceipts.orderId))
    .where(and(eq(orders.id, orderId), or(eq(orders.userId, user.id), exists(staff))))
    .limit(1);

  if (!receipt) return new Response(null, { status: 404, headers: privateHeaders });
  const ext = transferReceiptExtensions[receipt.contentType as TransferReceiptType];
  return new Response(Uint8Array.from(receipt.contents), {
    headers: {
      ...privateHeaders,
      "Content-Type": receipt.contentType,
      "Content-Disposition": `attachment; filename="comprobante.${ext}"`,
    },
  });
}
