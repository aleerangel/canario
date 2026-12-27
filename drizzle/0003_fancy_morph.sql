CREATE TYPE "public"."budget_kind" AS ENUM('expense_cap', 'savings_goal');--> statement-breakpoint
CREATE TYPE "public"."budget_mode" AS ENUM('fixed_cents', 'percent_of_expected_income');--> statement-breakpoint
CREATE TYPE "public"."budget_scope" AS ENUM('all', 'personal', 'business');--> statement-breakpoint
CREATE TYPE "public"."recurrence_frequency" AS ENUM('monthly', 'yearly');--> statement-breakpoint
CREATE TYPE "public"."recurrence_kind" AS ENUM('income', 'expense');--> statement-breakpoint
CREATE TABLE "budgets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"budget_kind" "budget_kind" NOT NULL,
	"scope" "budget_scope" NOT NULL,
	"category_id" uuid,
	"target_account_id" uuid,
	"mode" "budget_mode" NOT NULL,
	"target_value" bigint NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "budgets_target_value_positive" CHECK ("budgets"."target_value" > 0),
	CONSTRAINT "budgets_percent_max_10000" CHECK ("budgets"."mode" <> 'percent_of_expected_income' OR "budgets"."target_value" <= 10000),
	CONSTRAINT "budgets_kind_target_consistency" CHECK (("budgets"."budget_kind" = 'expense_cap' AND "budgets"."target_account_id" IS NULL) OR ("budgets"."budget_kind" = 'savings_goal' AND "budgets"."category_id" IS NULL)),
	CONSTRAINT "budgets_version_positive" CHECK ("budgets"."version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "recurrences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" "recurrence_kind" NOT NULL,
	"scope" "transaction_scope" NOT NULL,
	"description" text NOT NULL,
	"amount_cents" bigint NOT NULL,
	"frequency" "recurrence_frequency" NOT NULL,
	"expected_day" smallint NOT NULL,
	"pessimistic_day" smallint,
	"start_date" date NOT NULL,
	"end_date" date,
	"account_id" uuid,
	"credit_card_id" uuid,
	"category_id" uuid,
	"active" boolean DEFAULT true NOT NULL,
	"allocation_rules" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recurrences_amount_positive" CHECK ("recurrences"."amount_cents" > 0),
	CONSTRAINT "recurrences_expected_day_range" CHECK ("recurrences"."expected_day" BETWEEN 1 AND 31),
	CONSTRAINT "recurrences_pessimistic_day_range" CHECK ("recurrences"."pessimistic_day" IS NULL OR ("recurrences"."pessimistic_day" BETWEEN 1 AND 31)),
	CONSTRAINT "recurrences_end_date_after_start" CHECK ("recurrences"."end_date" IS NULL OR "recurrences"."end_date" >= "recurrences"."start_date"),
	CONSTRAINT "recurrences_account_xor_card" CHECK (("recurrences"."account_id" IS NOT NULL) <> ("recurrences"."credit_card_id" IS NOT NULL)),
	CONSTRAINT "recurrences_income_not_card" CHECK ("recurrences"."kind" = 'expense' OR "recurrences"."credit_card_id" IS NULL),
	CONSTRAINT "recurrences_version_positive" CHECK ("recurrences"."version" >= 1)
);
--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_target_account_id_accounts_id_fk" FOREIGN KEY ("target_account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurrences" ADD CONSTRAINT "recurrences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurrences" ADD CONSTRAINT "recurrences_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurrences" ADD CONSTRAINT "recurrences_credit_card_id_credit_cards_id_fk" FOREIGN KEY ("credit_card_id") REFERENCES "public"."credit_cards"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurrences" ADD CONSTRAINT "recurrences_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_budgets_user_active" ON "budgets" USING btree ("user_id","active","budget_kind");--> statement-breakpoint
CREATE INDEX "idx_recurrences_user_active" ON "recurrences" USING btree ("user_id","active");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_recurrence_id_recurrences_id_fk" FOREIGN KEY ("recurrence_id") REFERENCES "public"."recurrences"("id") ON DELETE set null ON UPDATE no action;