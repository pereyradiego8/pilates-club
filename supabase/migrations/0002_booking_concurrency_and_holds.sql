-- Migración Módulo 3: Índices para expiración rápida de holds de checkout y agenda operativa diaria
CREATE INDEX IF NOT EXISTS idx_bookings_pending_holds
  ON public.bookings (hold_expires_at)
  WHERE status = 'PENDING_PAYMENT_HOLD';

CREATE INDEX IF NOT EXISTS idx_bookings_by_session_status
  ON public.bookings (class_session_id, status);

CREATE INDEX IF NOT EXISTS idx_session_ledger_user_created
  ON public.session_ledger (user_id, created_at DESC);

-- Función auxiliar para liberar holds vencidos (>10 min sin pago aprobado en MercadoPago)
CREATE OR REPLACE FUNCTION public.release_expired_booking_holds()
RETURNS INTEGER
LANGUAGE plpgsql
AS $$
DECLARE
  released_count INTEGER := 0;
  rec RECORD;
BEGIN
  FOR rec IN
    SELECT b.id, b.class_session_id
    FROM public.bookings b
    LEFT JOIN public.booking_batches bb ON bb.id = b.batch_id
    LEFT JOIN public.orders o ON o.id = bb.order_id
    WHERE b.status = 'PENDING_PAYMENT_HOLD'
      AND b.hold_expires_at IS NOT NULL
      AND b.hold_expires_at < NOW()
      AND (o.id IS NULL OR o.payment_status <> 'APPROVED')
    FOR UPDATE OF b SKIP LOCKED
  LOOP
    UPDATE public.bookings
       SET status = 'CANCELLED_EARLY_RECOVERED',
           cancelled_at = NOW()
     WHERE id = rec.id;

    UPDATE public.class_sessions
       SET seats_occupied = GREATEST(0, seats_occupied - 1),
           lock_version = lock_version + 1
     WHERE id = rec.class_session_id;

    released_count := released_count + 1;
  END LOOP;

  RETURN released_count;
END;
$$;