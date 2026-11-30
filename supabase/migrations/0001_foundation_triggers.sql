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

CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON public.users
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TRIGGER trg_fixed_subs_updated_at BEFORE UPDATE ON public.fixed_subscriptions
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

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

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION public.handle_new_auth_user();