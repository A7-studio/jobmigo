ALTER TABLE "ai_opportunity" ADD COLUMN "tier" text;--> statement-breakpoint
ALTER TABLE "ai_opportunity" ADD COLUMN "kenya" text DEFAULT 'unknown' NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_opportunity" ADD COLUMN "last_contact_on" date;--> statement-breakpoint
ALTER TABLE "ai_opportunity" ADD COLUMN "assessment_due_on" date;--> statement-breakpoint
ALTER TABLE "ai_opportunity" ADD CONSTRAINT "ck_ai_opportunity_tier" CHECK ("ai_opportunity"."tier" in ('A', 'B', 'C', 'D'));--> statement-breakpoint
ALTER TABLE "ai_opportunity" ADD CONSTRAINT "ck_ai_opportunity_kenya" CHECK ("ai_opportunity"."kenya" in ('yes', 'no', 'unknown'));