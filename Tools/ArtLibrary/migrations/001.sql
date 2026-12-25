CREATE TABLE assets(
 id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('reference','concept')),
 hash TEXT NOT NULL UNIQUE, path TEXT NOT NULL UNIQUE, original TEXT NOT NULL,
 width INTEGER, height INTEGER, bytes INTEGER, created TEXT, updated TEXT,
 meta TEXT NOT NULL, purged TEXT
);
CREATE VIRTUAL TABLE search USING fts5(id UNINDEXED, body);
CREATE TABLE terms(id INTEGER PRIMARY KEY AUTOINCREMENT,category TEXT,name TEXT NOT NULL,normalized TEXT NOT NULL,parent INTEGER REFERENCES terms);
CREATE UNIQUE INDEX siblings ON terms(category,ifnull(parent,0),normalized);
INSERT INTO terms(category,name,normalized,parent) VALUES
('subjects','Greater Faydark','greater faydark',NULL),
('subjects','Wizard Spires','wizard spires',1),
('subjects','Kelethin','kelethin',1),
('subjects','Forest','forest',1),
('subjects','Trees','trees',4),
('subjects','Canopy','canopy',4),
('subjects','Forest Floor','forest floor',4),
('subjects','Paths','paths',4),
('subjects','Stone Circles','stone circles',1),
('subjects','Felwithe Entrance','felwithe entrance',1),
('subjects','Crushbone Entrance','crushbone entrance',1);
CREATE TABLE links(asset TEXT REFERENCES assets, term INTEGER REFERENCES terms, PRIMARY KEY(asset,term));
CREATE INDEX byterm ON links(term,asset);
CREATE TABLE sources(id INTEGER PRIMARY KEY,asset TEXT REFERENCES assets,details TEXT,UNIQUE(asset,details));
CREATE TABLE inputs(asset TEXT REFERENCES assets,input TEXT REFERENCES assets,PRIMARY KEY(asset,input));
CREATE TABLE events(id INTEGER PRIMARY KEY AUTOINCREMENT,asset TEXT REFERENCES assets,stream TEXT CHECK(stream IN ('human','ai')),reviewer TEXT,time TEXT,value TEXT,reason TEXT,score INTEGER,rubric TEXT);
CREATE INDEX latest ON events(asset,stream,id DESC);
CREATE VIEW library AS SELECT a.*,coalesce(h.value,'pending') status,coalesce(r.value,'unreviewed') recommendation,r.score,r.reason rationale
 FROM assets a LEFT JOIN events h ON h.id=(SELECT id FROM events WHERE asset=a.id AND stream='human' ORDER BY id DESC LIMIT 1)
 LEFT JOIN events r ON r.id=(SELECT id FROM events WHERE asset=a.id AND stream='ai' ORDER BY id DESC LIMIT 1)
 WHERE a.purged IS NULL;
PRAGMA user_version=1;
