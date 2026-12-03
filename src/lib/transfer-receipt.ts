export const maxTransferReceiptBytes = 2 * 1024 * 1024;
export const transferReceiptExtensions = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
} as const;

export type TransferReceiptType = keyof typeof transferReceiptExtensions;

export function transferReceiptPath(orderId: string) {
  return `/api/transfer-receipts/${orderId}`;
}
