-- 1. Inmutabilidad contable absoluta en session_ledger (append-only)
CREATE OR REPLACE FUNCTION public.prevent_session_ledger_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Operación prohibida: session_ledger es un libro mayor inmutable (append-only).';
END;
$$;

DROP TRIGGER IF EXISTS trg_session_ledger_immutable ON public.session_ledger;
CREATE TRIGGER trg_session_ledger_immutable
BEFORE UPDATE OR DELETE ON public.session_ledger
FOR EACH ROW
EXECUTE FUNCTION public.prevent_session_ledger_mutation();

-- 2. Actualización automática de updated_at
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_users_updated_at ON public.users;
CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON public.users
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_fixed_subs_updated_at ON public.fixed_subscriptions;
CREATE TRIGGER trg_fixed_subs_updated_at BEFORE UPDATE ON public.fixed_subscriptions
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_bookings_updated_at ON public.bookings;
CREATE TRIGGER trg_bookings_updated_at BEFORE UPDATE ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- 3. Sincronización automática Supabase Auth (auth.users) -> public.users
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.users (id, email, full_name, phone_e164, role)
  VALUES (
    NEW.id,
    LOWER(NEW.email),
    COALESCE(NEW.raw_user_meta_data->>'full_name', SPLIT_PART(NEW.email, '@', 1)),
    NEW.raw_user_meta_data->>'phone_e164',
    'ALUMNA'
  )
  ON CONFLICT (email) DO UPDATE
    SET full_name = COALESCE(EXCLUDED.full_name, public.users.full_name);
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF to_regclass('auth.users') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
    CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
      FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();
  END IF;
END;
$$;

--> statement-breakpoint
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

--> statement-breakpoint
-- Los catálogos y las operaciones pasan por el servidor. El middleware
-- consulta por PostgREST solo el ID y rol de la alumna autenticada.
DO $$
DECLARE
  app_table text;
  api_role text;
BEGIN
  FOREACH app_table IN ARRAY ARRAY[
    'addon_vouchers',
    'booking_batches',
    'bookings',
    'checkout_addons',
    'class_sessions',
    'cms_sections',
    'coach_disciplines',
    'coaches',
    'disciplines',
    'discount_coupons',
    'events',
    'faqs',
    'fixed_subscription_slots',
    'fixed_subscriptions',
    'gallery_items',
    'notification_logs',
    'order_items',
    'order_shipments',
    'orders',
    'pack_plans',
    'products',
    'schedule_exceptions',
    'session_ledger',
    'subscription_billing_cycles',
    'terms_acceptances',
    'terms_versions',
    'testimonials',
    'user_packs',
    'user_virtual_memberships',
    'users',
    'video_library',
    'virtual_membership_plans',
    'waitlist_entries',
    'webhook_events',
    'weekly_schedules'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', app_table);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', app_table);
    FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM %I', app_table, api_role);
      END IF;
    END LOOP;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated')
     AND to_regprocedure('auth.uid()') IS NOT NULL THEN
    GRANT SELECT (id, role) ON public.users TO authenticated;
    DROP POLICY IF EXISTS read_own_app_role ON public.users;
    CREATE POLICY read_own_app_role ON public.users FOR SELECT TO authenticated
      USING ((SELECT auth.uid()) = id);
    DROP POLICY IF EXISTS restrict_app_role_to_owner ON public.users;
    CREATE POLICY restrict_app_role_to_owner ON public.users AS RESTRICTIVE
      FOR SELECT TO authenticated USING ((SELECT auth.uid()) = id);
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.release_expired_booking_holds() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.handle_new_auth_user() FROM PUBLIC;
DO $$
DECLARE api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION public.release_expired_booking_holds(), public.handle_new_auth_user() FROM %I', api_role);
    END IF;
  END LOOP;
END;
$$;
