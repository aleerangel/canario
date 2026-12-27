CREATE TYPE "public"."account_role" AS ENUM('operational', 'bills_pocket', 'goal_pocket', 'emergency_reserve');--> statement-breakpoint
CREATE TYPE "public"."category_type" AS ENUM('income', 'expense', 'both');--> statement-breakpoint
CREATE TYPE "public"."transaction_direction" AS ENUM('in', 'out');--> statement-breakpoint
CREATE TYPE "public"."transaction_kind" AS ENUM('income', 'expense', 'refund', 'transfer', 'balance_adjustment', 'yield');--> statement-breakpoint
CREATE TYPE "public"."transaction_scope" AS ENUM('personal', 'business');--> statement-breakpoint
CREATE TYPE "public"."transaction_status" AS ENUM('pending', 'paid');--> statement-breakpoint
CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"role" "account_role" NOT NULL,
	"initial_balance_cents" bigint DEFAULT 0 NOT NULL,
	"cdi_percent_bps" integer,
	"target_amount_cents" bigint,
	"target_date" date,
	"target_months" smallint,
	"archived_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "accounts_cdi_percent_bps_non_negative" CHECK ("accounts"."cdi_percent_bps" IS NULL OR "accounts"."cdi_percent_bps" >= 0),
	CONSTRAINT "accounts_target_amount_positive" CHECK ("accounts"."target_amount_cents" IS NULL OR "accounts"."target_amount_cents" > 0),
	CONSTRAINT "accounts_target_months_positive" CHECK ("accounts"."target_months" IS NULL OR "accounts"."target_months" > 0),
	CONSTRAINT "accounts_version_positive" CHECK ("accounts"."version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"type" "category_type" NOT NULL,
	"scope" "transaction_scope" NOT NULL,
	"color_token" text,
	"icon" text,
	"archived_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "categories_version_positive" CHECK ("categories"."version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "economic_indicators" (
	"code" text PRIMARY KEY NOT NULL,
	"rate_bps" integer NOT NULL,
	"reference_date" date NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "economic_indicators_rate_non_negative" CHECK ("economic_indicators"."rate_bps" >= 0)
);
--> statement-breakpoint
CREATE TABLE "expense_reservations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"bills_pocket_account_id" uuid NOT NULL,
	"transaction_id" uuid,
	"invoice_id" uuid,
	"reserved_amount_cents" bigint NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "expense_reservations_amount_positive" CHECK ("expense_reservations"."reserved_amount_cents" > 0),
	CONSTRAINT "expense_reservations_target_xor" CHECK (("expense_reservations"."transaction_id" IS NOT NULL) <> ("expense_reservations"."invoice_id" IS NOT NULL)),
	CONSTRAINT "expense_reservations_version_positive" CHECK ("expense_reservations"."version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" "transaction_kind" NOT NULL,
	"direction" "transaction_direction" NOT NULL,
	"scope" "transaction_scope" NOT NULL,
	"status" "transaction_status" NOT NULL,
	"amount_cents" bigint NOT NULL,
	"description" text NOT NULL,
	"notes" text,
	"due_date" date NOT NULL,
	"pessimistic_due_date" date,
	"paid_at" timestamp with time zone,
	"paid_date" date,
	"account_id" uuid,
	"credit_card_id" uuid,
	"invoice_id" uuid,
	"category_id" uuid,
	"transfer_group_id" uuid,
	"installment_group_id" uuid,
	"installment_number" smallint,
	"installment_total" smallint,
	"recurrence_id" uuid,
	"recurrence_occurrence_date" date,
	"sale_id" uuid,
	"sale_amortization_id" uuid,
	"invoice_payment_id" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transactions_amount_positive" CHECK ("transactions"."amount_cents" > 0),
	CONSTRAINT "transactions_paid_consistency" CHECK (("transactions"."status" = 'paid') = ("transactions"."paid_at" IS NOT NULL AND "transactions"."paid_date" IS NOT NULL)),
	CONSTRAINT "transactions_transfer_group_required" CHECK ("transactions"."kind" <> 'transfer' OR "transactions"."transfer_group_id" IS NOT NULL),
	CONSTRAINT "transactions_account_or_card_required" CHECK ("transactions"."account_id" IS NOT NULL OR "transactions"."credit_card_id" IS NOT NULL),
	CONSTRAINT "transactions_version_positive" CHECK ("transactions"."version" >= 1)
);
--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_reservations" ADD CONSTRAINT "expense_reservations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_reservations" ADD CONSTRAINT "expense_reservations_bills_pocket_account_id_accounts_id_fk" FOREIGN KEY ("bills_pocket_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_reservations" ADD CONSTRAINT "expense_reservations_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_accounts_user_role" ON "accounts" USING btree ("user_id","role");--> statement-breakpoint
CREATE INDEX "idx_categories_user_scope" ON "categories" USING btree ("user_id","scope");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_res_pocket_tx" ON "expense_reservations" USING btree ("bills_pocket_account_id","transaction_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_res_pocket_invoice" ON "expense_reservations" USING btree ("bills_pocket_account_id","invoice_id");--> statement-breakpoint
CREATE INDEX "idx_res_pocket" ON "expense_reservations" USING btree ("user_id","bills_pocket_account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_tx_recurrence_occurrence" ON "transactions" USING btree ("recurrence_id","recurrence_occurrence_date") WHERE "transactions"."recurrence_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_tx_paid_month" ON "transactions" USING btree ("user_id","paid_date" DESC,"scope","kind") WHERE "transactions"."status" = 'paid';--> statement-breakpoint
CREATE INDEX "idx_tx_pending_due" ON "transactions" USING btree ("user_id","due_date") WHERE "transactions"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "idx_tx_account_paid" ON "transactions" USING btree ("user_id","account_id","direction") INCLUDE ("amount_cents") WHERE "transactions"."status" = 'paid' AND "transactions"."account_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_tx_invoice" ON "transactions" USING btree ("user_id","invoice_id") WHERE "transactions"."invoice_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_tx_extract_cursor" ON "transactions" USING btree ("user_id",COALESCE("paid_date", "due_date") DESC,"id" DESC);--> statement-breakpoint
CREATE INDEX "idx_tx_transfer_group" ON "transactions" USING btree ("user_id","transfer_group_id") WHERE "transactions"."transfer_group_id" IS NOT NULL;