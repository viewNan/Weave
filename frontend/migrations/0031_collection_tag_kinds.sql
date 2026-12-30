-- What a tag is about, so filters can be shown in groups. A tag without a row here is not sorted yet.
CREATE TABLE collection_tag_kinds (
  tag TEXT PRIMARY KEY COLLATE NOCASE,
  kind TEXT NOT NULL CHECK (kind IN ('style', 'subject', 'colour', 'time', 'form'))
);
