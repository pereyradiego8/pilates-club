export function voucherStatusLabel(status: string, expiresAt: Date | string) {
  if (status === "REDEEMED") return "Canjeado";
  if (status === "EXPIRED" || new Date(expiresAt).getTime() <= Date.now())
    return "Vencido";
  return status === "ISSUED" ? "Disponible" : "No disponible";
}
