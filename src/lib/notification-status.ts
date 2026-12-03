export const recoverableNotificationTemplates = [
  "PACK_PURCHASE_WITH_6H_POLICY",
  "BOOKING_CONFIRMATION_AND_VOUCHER",
  "PARTNER_ADDON_SALE_ALERT",
  "CLASS_REMINDER_18H",
  "PACK_EXPIRY_WARNING",
] as const;

export const notificationStatusLabel: Record<string, string> = {
  QUEUED: "En cola",
  RETRY_PENDING: "Reintento pendiente",
  FAILED: "Reintentos agotados",
  EXPIRED: "Aviso vencido",
  ACCEPTED: "Aceptado por proveedor · entrega pendiente",
  DELIVERED: "Entrega confirmada por proveedor",
  DELIVERY_FAILED: "Falla de entrega informada por proveedor",
  SIMULATED: "Simulado",
  SENT: "Envío registrado · entrega sin confirmar",
};
