CREATE TABLE queue (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  count INTEGER NOT NULL CHECK (count BETWEEN 0 AND 999),
  status TEXT NOT NULL CHECK (status IN ('open', 'break', 'closed')),
  updated_at TEXT NOT NULL,
  version INTEGER NOT NULL CHECK (version >= 1)
);
