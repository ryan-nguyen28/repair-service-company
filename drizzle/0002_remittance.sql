CREATE TABLE "remittance" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"holder_id" text NOT NULL,
	"delivered_by" text NOT NULL,
	"received_by" text NOT NULL,
	"method" text NOT NULL,
	"income_total" bigint NOT NULL,
	"expense_total" bigint NOT NULL,
	"amount" bigint NOT NULL,
	"line_count" integer NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"cancelled_at" timestamp with time zone,
	"cancelled_by" text,
	"cancel_reason" text,
	CONSTRAINT "remittance_code_unique" UNIQUE("code"),
	CONSTRAINT "remittance_method_check" CHECK ("remittance"."method" in ('cash','transfer')),
	CONSTRAINT "remittance_amount_check" CHECK ("remittance"."amount" = "remittance"."income_total" - "remittance"."expense_total" and "remittance"."income_total" >= 0 and "remittance"."expense_total" >= 0 and "remittance"."line_count" > 0),
	CONSTRAINT "remittance_cancel_check" CHECK (("remittance"."cancelled_at" is null and "remittance"."cancelled_by" is null and "remittance"."cancel_reason" is null) or ("remittance"."cancelled_at" is not null and "remittance"."cancelled_by" is not null and length(trim(coalesce("remittance"."cancel_reason", ''))) > 0))
);
--> statement-breakpoint
CREATE TABLE "remittance_counter" (
	"day" text PRIMARY KEY NOT NULL,
	"last" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "remittance_line" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"remittance_id" uuid NOT NULL,
	"money_line_id" uuid,
	"order_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"amount" bigint NOT NULL,
	"active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
ALTER TABLE "money_line" ADD COLUMN "holder_id" text;--> statement-breakpoint
ALTER TABLE "remittance" ADD CONSTRAINT "remittance_holder_id_user_id_fk" FOREIGN KEY ("holder_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "remittance" ADD CONSTRAINT "remittance_delivered_by_user_id_fk" FOREIGN KEY ("delivered_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "remittance" ADD CONSTRAINT "remittance_received_by_user_id_fk" FOREIGN KEY ("received_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "remittance" ADD CONSTRAINT "remittance_cancelled_by_user_id_fk" FOREIGN KEY ("cancelled_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "remittance_line" ADD CONSTRAINT "remittance_line_remittance_id_remittance_id_fk" FOREIGN KEY ("remittance_id") REFERENCES "public"."remittance"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "remittance_line" ADD CONSTRAINT "remittance_line_money_line_id_money_line_id_fk" FOREIGN KEY ("money_line_id") REFERENCES "public"."money_line"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "remittance_line" ADD CONSTRAINT "remittance_line_order_id_service_order_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."service_order"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "remittance_holder_idx" ON "remittance" USING btree ("holder_id","created_at");--> statement-breakpoint
CREATE INDEX "remittance_created_idx" ON "remittance" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "remittance_line_remittance_idx" ON "remittance_line" USING btree ("remittance_id");--> statement-breakpoint
CREATE UNIQUE INDEX "remittance_line_active_uq" ON "remittance_line" USING btree ("money_line_id") WHERE "remittance_line"."active";--> statement-breakpoint
ALTER TABLE "money_line" ADD CONSTRAINT "money_line_holder_id_user_id_fk" FOREIGN KEY ("holder_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "money_line_holder_idx" ON "money_line" USING btree ("holder_id");--> statement-breakpoint
ALTER TABLE "money_line" ADD CONSTRAINT "money_line_holder_check" CHECK ("money_line"."holder_id" is null or "money_line"."kind" = 'expense' or "money_line"."payment_method" = 'direct');--> statement-breakpoint
-- Dữ liệu cũ: khoản Chi / Thu trực tiếp do KTV nhập → KTV đó đang cầm tiền; Sale Admin nhập → Công ty (null)
UPDATE "money_line" ml SET "holder_id" = ml."created_by"
FROM "user" u
WHERE u."id" = ml."created_by" AND u."role" = 'technician'
  AND (ml."kind" = 'expense' OR ml."payment_method" = 'direct');
