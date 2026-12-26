-- Copied into every access token; raising it voids tokens issued before for sensitive operations.
ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0;
