-- Letters visitors leave on the demo site. Only the demo database fills these tables; production keeps them empty.
-- The daily demo reset keeps the letters. A deleted letter keeps its row without text, so it still counts towards the limits.
CREATE TABLE demo_guestbook (
  id TEXT PRIMARY KEY,
  page TEXT NOT NULL,
  x REAL NOT NULL,
  y INTEGER NOT NULL,
  name TEXT NOT NULL,
  message TEXT NOT NULL,
  visitor_hash TEXT NOT NULL,
  delete_key_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE INDEX demo_guestbook_created ON demo_guestbook(created_at);

-- The random salt behind visitor_hash. The daily reset clears it, so a visitor cannot be followed from day to day.
CREATE TABLE demo_guestbook_salt (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  salt TEXT NOT NULL
);
