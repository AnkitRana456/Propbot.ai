-- Migration 0027 (additive): record which AI provider answered, which embedding model produced each vector,
-- and a content hash for duplicate-document detection.
ALTER TABLE "llm_calls" ADD COLUMN IF NOT EXISTS "provider" varchar(30);
--> statement-breakpoint
ALTER TABLE "llm_calls" ADD COLUMN IF NOT EXISTS "fallback_from" varchar(30);
--> statement-breakpoint
ALTER TABLE "knowledge_chunks" ADD COLUMN IF NOT EXISTS "embedding_model" varchar(120);
--> statement-breakpoint
ALTER TABLE "knowledge_sources" ADD COLUMN IF NOT EXISTS "content_hash" varchar(64);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "knowledge_sources_bot_hash_idx" ON "knowledge_sources" ("chatbot_id", "content_hash");
--> statement-breakpoint
-- Existing 3072-number vectors can only have come from Gemini embeddings; tag them so they stay searchable.
-- Other legacy vectors are ambiguous and stay untagged: they are found by keyword search until re-trained.
-- (Counting commas works whether the column is pgvector or plain text.)
UPDATE "knowledge_chunks" SET "embedding_model" = 'gemini:models/gemini-embedding-001:3072'
WHERE "embedding_model" IS NULL AND "embedding" IS NOT NULL
  AND length("embedding"::text) - length(replace("embedding"::text, ',', '')) + 1 = 3072;
