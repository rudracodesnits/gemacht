BEGIN IMMEDIATE;
CREATE TABLE IF NOT EXISTS index_metadata(configuration TEXT PRIMARY KEY, algorithm_version INTEGER,creation_date TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS tracks(id INTEGER PRIMARY KEY AUTOINCREMENT,path TEXT UNIQUE,source_identifier TEXT UNIQUE,title TEXT,artist TEXT,album TEXT,duration REAL,release_date TEXT,genre TEXT,artwork_reference TEXT,indexed_at TEXT DEFAULT CURRENT_TIMESTAMP,fingerprint_version INTEGER,fingerprint_count INTEGER);
CREATE TABLE IF NOT EXISTS fingerprints(fingerprint_key INTEGER,track_id INTEGER REFERENCES tracks(id) ON DELETE CASCADE,anchor_time INTEGER,PRIMARY KEY(fingerprint_key,track_id,anchor_time)) WITHOUT ROWID;
PRAGMA user_version=1;
COMMIT;
