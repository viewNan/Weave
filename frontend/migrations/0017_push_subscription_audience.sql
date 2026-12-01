-- 'owner' devices receive every notification; 'brief' devices (public sign-ups) receive only the Morning Brief.
ALTER TABLE push_subscriptions ADD COLUMN audience TEXT NOT NULL DEFAULT 'owner';
