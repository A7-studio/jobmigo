-- The apply queue is private while it is tried out: only the owner role may use it.
INSERT INTO "role_permission" ("role_id", "permission") SELECT r."id", 'apply_queue.use' FROM "role" r WHERE r."name" = 'owner' ON CONFLICT DO NOTHING;
