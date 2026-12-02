-- Saved moments (worker/moments.ts): a point on a track page with a title and a note, kept per Access email until
-- its owner deletes it. Not touched by the daily cron, which deletes only old visit rows.
CREATE TABLE moments (
  id TEXT PRIMARY KEY,           -- random UUID
  owner TEXT NOT NULL,           -- the saver's Cloudflare Access email, lower case
  deployment_id TEXT NOT NULL,
  run_id TEXT NOT NULL,          -- the run on screen when saved; its link opens the successor after a re-export
  t REAL NOT NULL,               -- cursor time, Unix seconds
  path TEXT NOT NULL,            -- page path and query (cursor, settings and camera): reopens the view
  title TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_utc TEXT NOT NULL,     -- ISO UTC, seconds
  updated_utc TEXT NOT NULL
);
CREATE INDEX moments_owner ON moments (owner);
CREATE INDEX moments_deployment ON moments (deployment_id);

-- Who else sees a moment: an Access email, lower case, or '*' for everyone who can open the viewer.
CREATE TABLE moment_shares (
  moment_id TEXT NOT NULL REFERENCES moments (id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  PRIMARY KEY (moment_id, email)
);
CREATE INDEX moment_shares_email ON moment_shares (email);
