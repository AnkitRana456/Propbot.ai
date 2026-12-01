-- Migration 0028: Scalable chat message storage with TimescaleDB hypertable and 30-day compression
CREATE EXTENSION IF NOT EXISTS timescaledb;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "chat_messages" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "conversation_id" uuid NOT NULL REFERENCES "conversations"("id") ON DELETE CASCADE,
  "sender_id" text,
  "sender_type" text NOT NULL,
  "messenger_id" text,
  "content" text NOT NULL,
  "attachment_url" text,
  "metadata" jsonb DEFAULT '{}'::jsonb,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("id", "created_at")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "chat_messages_conversation_created_idx"
  ON "chat_messages" ("conversation_id", "created_at" DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "chat_messages_messenger_id_idx"
  ON "chat_messages" ("messenger_id")
  WHERE "messenger_id" IS NOT NULL;
--> statement-breakpoint
SELECT create_hypertable(
  'chat_messages',
  'created_at',
  chunk_time_interval => INTERVAL '1 month',
  if_not_exists => TRUE
);
--> statement-breakpoint
-- Enable native TimescaleDB compression and 30-day policy when running under Timescale Community/Cloud license.
-- On Apache-licensed TimescaleDB (e.g. Neon), compression is not supported and is skipped cleanly.
-- IMPORTANT: No data retention / chunk-dropping policy is added; all messages are retained permanently.
DO $$
BEGIN
  IF current_setting('timescaledb.license', true) = 'timescale' THEN
    ALTER TABLE "chat_messages" SET (
      timescaledb.compress,
      timescaledb.compress_segmentby = 'conversation_id',
      timescaledb.compress_orderby = 'created_at DESC'
    );
    PERFORM add_compression_policy('chat_messages', INTERVAL '30 days', if_not_exists => TRUE);
  ELSE
    RAISE NOTICE 'TimescaleDB compression skipped: current license is "%" (requires "timescale" license)', current_setting('timescaledb.license', true);
  END IF;
EXCEPTION
  WHEN feature_not_supported THEN
    RAISE NOTICE 'TimescaleDB compression not supported on this PostgreSQL instance: %', SQLERRM;
END
$$;
