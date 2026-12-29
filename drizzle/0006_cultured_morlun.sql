ALTER TABLE "credit_cards" DROP CONSTRAINT "credit_cards_closing_day_range";--> statement-breakpoint
ALTER TABLE "credit_cards" DROP CONSTRAINT "credit_cards_due_day_range";--> statement-breakpoint
ALTER TABLE "credit_cards" ADD CONSTRAINT "credit_cards_closing_day_range" CHECK ("credit_cards"."closing_day" >= 1 AND "credit_cards"."closing_day" <= 31);--> statement-breakpoint
ALTER TABLE "credit_cards" ADD CONSTRAINT "credit_cards_due_day_range" CHECK ("credit_cards"."due_day" >= 1 AND "credit_cards"."due_day" <= 31);