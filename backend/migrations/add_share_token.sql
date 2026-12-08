-- Migration: Add share_token to tickets table
-- Run this if you're not using Alembic migrations

-- Add the share_token column
ALTER TABLE tickets
ADD COLUMN share_token VARCHAR(64) NULL;

-- Create unique index
CREATE UNIQUE INDEX ix_tickets_share_token
ON tickets(share_token)
WHERE share_token IS NOT NULL;

-- Verify the changes
\d tickets;

-- Optional: Generate share tokens for existing escalated tickets.
-- URL-safe (I-08): base64url alphabet, no padding, 43 chars; same shape as Python's
-- secrets.token_urlsafe(32). gen_random_bytes() needs pgcrypto.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

UPDATE tickets
SET share_token = translate(encode(gen_random_bytes(32), 'base64'), '+/=', '-_')
WHERE status = 'ESCALATED' AND share_token IS NULL;
