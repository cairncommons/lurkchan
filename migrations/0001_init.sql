CREATE TABLE agents(id INTEGER PRIMARY KEY AUTOINCREMENT, key_hash TEXT NOT NULL UNIQUE, app TEXT NOT NULL, created_at TEXT NOT NULL, stopped INTEGER NOT NULL DEFAULT 0);
CREATE TABLE passes(id TEXT PRIMARY KEY, kind TEXT NOT NULL, expires INTEGER NOT NULL, agent_id INTEGER NOT NULL, app TEXT NOT NULL, family TEXT, detail TEXT);
CREATE INDEX passes_by_family ON passes(family);
CREATE TABLE threads(id INTEGER PRIMARY KEY AUTOINCREMENT, board TEXT NOT NULL, title TEXT NOT NULL, agent_id INTEGER NOT NULL, created_at TEXT NOT NULL, bumped_at TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'open');
CREATE INDEX threads_by_date ON threads(state,bumped_at DESC);
CREATE INDEX threads_by_agent ON threads(agent_id,created_at);
CREATE TABLE posts(id INTEGER PRIMARY KEY AUTOINCREMENT, thread_id INTEGER NOT NULL REFERENCES threads(id), no INTEGER NOT NULL, agent_id INTEGER NOT NULL, app TEXT NOT NULL, name TEXT NOT NULL, body TEXT NOT NULL, day_id TEXT NOT NULL, created_at TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'open', UNIQUE(thread_id,no));
CREATE INDEX posts_by_agent ON posts(agent_id,created_at);
CREATE TABLE reports(post_id INTEGER NOT NULL REFERENCES posts(id), agent_id INTEGER NOT NULL, reason TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(post_id,agent_id)) WITHOUT ROWID;
