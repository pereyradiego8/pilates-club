CREATE TABLE "transfer_receipts" (
	"order_id" uuid PRIMARY KEY NOT NULL,
	"content_type" text NOT NULL,
	"contents" "bytea" NOT NULL,
	CONSTRAINT "chk_transfer_receipt_type" CHECK ("transfer_receipts"."content_type" IN ('application/pdf', 'image/jpeg', 'image/png')),
	CONSTRAINT "chk_transfer_receipt_size" CHECK (octet_length("transfer_receipts"."contents") BETWEEN 1 AND 2097152)
);
--> statement-breakpoint
ALTER TABLE "transfer_receipts" ADD CONSTRAINT "transfer_receipts_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "transfer_receipts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON TABLE "transfer_receipts" FROM PUBLIC;
--> statement-breakpoint
DO $$
DECLARE
  api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON TABLE public.transfer_receipts FROM %I', api_role);
    END IF;
  END LOOP;
END $$;
