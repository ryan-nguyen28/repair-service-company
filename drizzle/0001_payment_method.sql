ALTER TABLE "money_line" ADD COLUMN "payment_method" text;--> statement-breakpoint
CREATE INDEX "money_line_created_idx" ON "money_line" USING btree ("created_at");--> statement-breakpoint
ALTER TABLE "money_line" ADD CONSTRAINT "money_line_payment_method_check" CHECK ("money_line"."payment_method" is null or ("money_line"."kind" = 'income' and "money_line"."payment_method" in ('debt','direct')));