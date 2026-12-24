-- The city's statistics. D1 is the only copy of this history.

-- One value per subject, metric and UTC day. subject is "<registry>:<package>"
-- or "github:<owner>/<repo>". metric is downloads (that day's count), or a
-- snapshot taken that day: downloads_total, pulls_total, stars,
-- reverse_dependencies.
CREATE TABLE daily (
  subject TEXT NOT NULL,
  metric TEXT NOT NULL,
  day TEXT NOT NULL,
  value INTEGER NOT NULL,
  PRIMARY KEY (subject, metric, day)
) WITHOUT ROWID;

CREATE TABLE releases (
  repo TEXT NOT NULL,
  tag TEXT NOT NULL,
  published TEXT NOT NULL,
  url TEXT NOT NULL,
  PRIMARY KEY (repo, tag)
) WITHOUT ROWID;

-- Lists a source gives whole each time (versions, dependents, star days,
-- repository facts), and the catalog: the last good projects.json with its
-- presentation from portfolio.json. Each is one JSON body.
CREATE TABLE lists (
  subject TEXT NOT NULL,
  kind TEXT NOT NULL,
  body TEXT NOT NULL,
  PRIMARY KEY (subject, kind)
) WITHOUT ROWID;

-- One row per collection task: when it last ran, and what it last saw.
CREATE TABLE tasks (
  task TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  last_attempt TEXT NOT NULL,
  last_ok TEXT,
  last_error TEXT
);

-- Every API response body, rebuilt after each collection with its ETag, so a
-- request reads one row and parses nothing.
CREATE TABLE documents (
  path TEXT PRIMARY KEY,
  etag TEXT NOT NULL,
  built_at TEXT NOT NULL,
  body TEXT NOT NULL
) WITHOUT ROWID;
