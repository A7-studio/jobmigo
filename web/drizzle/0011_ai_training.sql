CREATE TABLE "ai_opportunity" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"platform" text NOT NULL,
	"role" text DEFAULT '' NOT NULL,
	"status" text NOT NULL,
	"url" text DEFAULT '' NOT NULL,
	"pay" text DEFAULT '' NOT NULL,
	"next_step" text DEFAULT '' NOT NULL,
	"next_step_on" date,
	"applied_on" date,
	"interviewed_on" date,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_ai_opportunity_status" CHECK ("ai_opportunity"."status" in ('not_applied', 'applied', 'assessment_pending', 'assessment_passed', 'assessment_failed', 'interview_invited', 'interviewed', 'waiting_for_work', 'working', 'closed'))
);
--> statement-breakpoint
ALTER TABLE "ai_opportunity" ADD CONSTRAINT "ai_opportunity_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_opportunity_user_idx" ON "ai_opportunity" USING btree ("user_id");