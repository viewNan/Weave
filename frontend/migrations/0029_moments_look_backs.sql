-- A few words next to a look-back, the day (Japan) it was made, and the earlier ones when a decision is looked at again:
-- a JSON list of {answer, note, on}, oldest first. Look-backs made before this have no day.
ALTER TABLE moments ADD COLUMN look_back_note TEXT NOT NULL DEFAULT '';
ALTER TABLE moments ADD COLUMN look_back_on TEXT NOT NULL DEFAULT '';
ALTER TABLE moments ADD COLUMN look_back_past TEXT NOT NULL DEFAULT '[]';
