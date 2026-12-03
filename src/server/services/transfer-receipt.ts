import { maxTransferReceiptBytes, type TransferReceiptType } from "@/lib/transfer-receipt";

export async function readCheckoutPayload(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data;")) {
    return { checkout: await request.json(), file: null };
  }

  const maxBodyBytes = maxTransferReceiptBytes + 128 * 1024;
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Falta el comprobante de transferencia.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBodyBytes) {
      await reader.cancel();
      throw new Error("El comprobante debe pesar hasta 2 MB.");
    }
    chunks.push(value);
  }

  const form = await new Response(Uint8Array.from(Buffer.concat(chunks)), {
    headers: { "content-type": contentType },
  }).formData();
  const checkout = form.get("checkout");
  const files = form.getAll("receipt");
  if (typeof checkout !== "string" || files.length !== 1 || typeof files[0] === "string") {
    throw new Error("Adjuntá un comprobante de transferencia.");
  }
  return { checkout: JSON.parse(checkout), file: files[0] };
}

export async function validateTransferReceipt(file: File | null) {
  if (!file?.size) throw new Error("Adjuntá un comprobante de transferencia.");
  if (file.size > maxTransferReceiptBytes) throw new Error("El comprobante debe pesar hasta 2 MB.");

  const contents = Buffer.from(await file.arrayBuffer());
  let contentType: TransferReceiptType | undefined;
  if (/^%PDF-[12]\.\d[\r\n]/.test(contents.toString("ascii", 0, 12)) &&
      /%%EOF\s*$/.test(contents.subarray(-1024).toString("latin1"))) {
    contentType = "application/pdf";
  } else if (contents.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" &&
      contents.subarray(12, 16).toString("ascii") === "IHDR" &&
      contents.subarray(-12).toString("hex") === "0000000049454e44ae426082") {
    contentType = "image/png";
  } else if (contents.subarray(0, 3).toString("hex") === "ffd8ff" &&
      contents.subarray(-2).toString("hex") === "ffd9") {
    contentType = "image/jpeg";
  }
  if (!contentType || file.type !== contentType) {
    throw new Error("Adjuntá un archivo PDF, JPG o PNG válido.");
  }
  return { contentType, contents };
}
