-- Private notes (/console/moments): one row per note, plus one optional look-back per month.
CREATE TABLE moments (
  id TEXT PRIMARY KEY,
  text TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('rough', 'decision', 'surprise', 'told', 'other')),
  happened_on TEXT NOT NULL,
  context TEXT NOT NULL DEFAULT '',
  hard TEXT NOT NULL DEFAULT '',
  did TEXT NOT NULL DEFAULT '',
  later TEXT NOT NULL DEFAULT '',
  care TEXT NOT NULL DEFAULT '',
  look_back TEXT NOT NULL DEFAULT '' CHECK (look_back IN ('', 'same', 'different', 'unsure')),
  source TEXT NOT NULL DEFAULT 'me' CHECK (source IN ('me', 'ai')),
  revision INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX moments_happened ON moments(happened_on, created_at);

-- answers is a JSON object; a question left out was not answered, which is different from "none" and "forgot".
CREATE TABLE moment_months (
  month TEXT PRIMARY KEY,
  answers TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
