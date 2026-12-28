CREATE TYPE "public"."catalog_item_type" AS ENUM('product', 'service');--> statement-breakpoint
CREATE TYPE "public"."sale_payment_mode" AS ENUM('cash', 'credit_fiado');--> statement-breakpoint
CREATE TYPE "public"."sale_status" AS ENUM('paid', 'partially_paid', 'pending');--> statement-breakpoint
CREATE TABLE "catalog_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"item_type" "catalog_item_type" NOT NULL,
	"default_price_cents" bigint NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "catalog_items_default_price_non_negative" CHECK ("catalog_items"."default_price_cents" >= 0),
	CONSTRAINT "catalog_items_version_positive" CHECK ("catalog_items"."version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "clients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"phone" text,
	"notes" text,
	"archived_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clients_version_positive" CHECK ("clients"."version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "sale_amortizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"sale_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"amount_cents" bigint NOT NULL,
	"paid_date" date NOT NULL,
	"paid_at" timestamp with time zone NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sale_amortizations_amount_positive" CHECK ("sale_amortizations"."amount_cents" > 0)
);
--> statement-breakpoint
CREATE TABLE "sale_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"sale_id" uuid NOT NULL,
	"catalog_item_id" uuid,
	"item_name_snapshot" text NOT NULL,
	"item_type_snapshot" "catalog_item_type" NOT NULL,
	"quantity" integer NOT NULL,
	"unit_price_cents" bigint NOT NULL,
	"line_total_cents" bigint NOT NULL,
	CONSTRAINT "sale_items_quantity_positive" CHECK ("sale_items"."quantity" > 0),
	CONSTRAINT "sale_items_unit_price_non_negative" CHECK ("sale_items"."unit_price_cents" >= 0),
	CONSTRAINT "sale_items_line_total_non_negative" CHECK ("sale_items"."line_total_cents" >= 0),
	CONSTRAINT "sale_items_line_total_consistent" CHECK ("sale_items"."line_total_cents" = ("sale_items"."quantity"::bigint * "sale_items"."unit_price_cents"))
);
--> statement-breakpoint
CREATE TABLE "sales" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"client_id" uuid NOT NULL,
	"payment_mode" "sale_payment_mode" NOT NULL,
	"status" "sale_status" NOT NULL,
	"sale_date" date NOT NULL,
	"due_date" date,
	"total_amount_cents" bigint NOT NULL,
	"paid_amount_cents" bigint DEFAULT 0 NOT NULL,
	"notes" text,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sales_total_amount_positive" CHECK ("sales"."total_amount_cents" > 0),
	CONSTRAINT "sales_paid_within_total" CHECK ("sales"."paid_amount_cents" >= 0 AND "sales"."paid_amount_cents" <= "sales"."total_amount_cents"),
	CONSTRAINT "sales_fiado_requires_due_date" CHECK ("sales"."payment_mode" <> 'credit_fiado' OR "sales"."due_date" IS NOT NULL),
	CONSTRAINT "sales_version_positive" CHECK ("sales"."version" >= 1)
);
--> statement-breakpoint
ALTER TABLE "catalog_items" ADD CONSTRAINT "catalog_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clients" ADD CONSTRAINT "clients_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_amortizations" ADD CONSTRAINT "sale_amortizations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_amortizations" ADD CONSTRAINT "sale_amortizations_sale_id_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "public"."sales"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_amortizations" ADD CONSTRAINT "sale_amortizations_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_sale_id_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "public"."sales"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_catalog_item_id_catalog_items_id_fk" FOREIGN KEY ("catalog_item_id") REFERENCES "public"."catalog_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_catalog_items_user_active" ON "catalog_items" USING btree ("user_id","active");--> statement-breakpoint
CREATE INDEX "idx_clients_user_archived" ON "clients" USING btree ("user_id","archived_at");--> statement-breakpoint
CREATE INDEX "idx_amort_paid_date" ON "sale_amortizations" USING btree ("user_id","paid_date" DESC,"sale_id");--> statement-breakpoint
CREATE INDEX "idx_amort_sale" ON "sale_amortizations" USING btree ("user_id","sale_id");--> statement-breakpoint
CREATE INDEX "idx_sale_items_sale" ON "sale_items" USING btree ("user_id","sale_id");--> statement-breakpoint
CREATE INDEX "idx_sales_open_fiado" ON "sales" USING btree ("user_id","due_date") WHERE "sales"."status" <> 'paid';--> statement-breakpoint
CREATE INDEX "idx_sales_user_client" ON "sales" USING btree ("user_id","client_id","sale_date" DESC);--> statement-breakpoint
CREATE INDEX "idx_sales_user_date" ON "sales" USING btree ("user_id","sale_date" DESC);--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_sale_id_sales_id_fk" FOREIGN KEY ("sale_id") REFERENCES "public"."sales"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_sale_amortization_id_sale_amortizations_id_fk" FOREIGN KEY ("sale_amortization_id") REFERENCES "public"."sale_amortizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_tx_sale" ON "transactions" USING btree ("user_id","sale_id") WHERE "transactions"."sale_id" IS NOT NULL;