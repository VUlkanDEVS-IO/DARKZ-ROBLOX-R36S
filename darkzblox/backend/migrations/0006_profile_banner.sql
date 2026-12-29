-- Persistent profile banner image (normalized to WebP by the client).
ALTER TABLE users ADD COLUMN profile_banner TEXT NOT NULL DEFAULT '';
