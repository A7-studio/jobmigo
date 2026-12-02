-- Sign-in is by Google or an emailed code, so no password is kept.
DELETE FROM "auth_account" WHERE "provider_id" = 'credential';
--> statement-breakpoint
-- An account whose address was never confirmed may have been made by someone else for
-- another person's address, so its sessions end too. Guests have no confirmed address
-- by design and keep theirs.
DELETE FROM "auth_session" WHERE "user_id" IN (
  SELECT "id" FROM "auth_user"
  WHERE "email_verified" = false AND "is_anonymous" IS NOT TRUE
);
