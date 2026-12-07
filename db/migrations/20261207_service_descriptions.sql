-- Add optional internal service notes/descriptions.
-- Additive migration: existing services and prices are preserved.
BEGIN;
ALTER TABLE public.services ADD COLUMN IF NOT EXISTS description text;
COMMIT;
