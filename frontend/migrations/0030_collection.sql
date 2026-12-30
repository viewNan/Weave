-- Things found elsewhere (/console/collection): projects, ideas, design references, prompts.
CREATE TABLE collection_folders (
  id TEXT PRIMARY KEY,
  parent_id TEXT REFERENCES collection_folders(id),
  name TEXT NOT NULL,
  -- What belongs here and what does not; whoever files an item reads it.
  note TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
  revision INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX collection_folder_names ON collection_folders(COALESCE(parent_id, ''), name COLLATE NOCASE) WHERE archived = 0;

-- number is shown as C0001 and is part of the page address, so it never changes and is never used again.
CREATE TABLE collection_items (
  number INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  -- NULL: not filed yet.
  folder_id TEXT REFERENCES collection_folders(id),
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  -- What the pictures show, written for search.
  picture TEXT NOT NULL DEFAULT '',
  -- What the owner likes about it, in the owner's words.
  liked TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  -- The address without the parts that differ between copies of one link.
  url_key TEXT NOT NULL DEFAULT '',
  origin TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'me' CHECK (source IN ('me', 'ai')),
  collected_on TEXT NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
  revision INTEGER NOT NULL DEFAULT 0,
  -- The revision the search index holds, and how many vectors it uses. Behind revision: index it again.
  indexed_revision INTEGER NOT NULL DEFAULT -1,
  vectors INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX collection_item_urls ON collection_items(url_key) WHERE url_key <> '';
CREATE INDEX collection_item_folders ON collection_items(folder_id);

CREATE TABLE collection_tags (
  item_number INTEGER NOT NULL REFERENCES collection_items(number),
  tag TEXT NOT NULL COLLATE NOCASE,
  PRIMARY KEY (item_number, tag)
);
CREATE INDEX collection_tag_names ON collection_tags(tag);

-- The files are in R2 under storage_key.
CREATE TABLE collection_images (
  id TEXT PRIMARY KEY,
  item_number INTEGER NOT NULL REFERENCES collection_items(number),
  storage_key TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX collection_image_items ON collection_images(item_number);

-- near: worked out from the search index and replaced with it. manual: set by the owner or on request.
CREATE TABLE collection_links (
  from_number INTEGER NOT NULL REFERENCES collection_items(number),
  to_number INTEGER NOT NULL REFERENCES collection_items(number),
  kind TEXT NOT NULL CHECK (kind IN ('near', 'manual')),
  score REAL NOT NULL DEFAULT 1,
  PRIMARY KEY (from_number, to_number, kind)
);

-- One-time addresses for sending a picture without signing in; only the hash is kept.
CREATE TABLE collection_uploads (
  token_hash TEXT PRIMARY KEY,
  item_number INTEGER NOT NULL REFERENCES collection_items(number),
  expires_at TEXT NOT NULL
);
