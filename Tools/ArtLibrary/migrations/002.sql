ALTER TABLE terms ADD COLUMN description TEXT DEFAULT '';
ALTER TABLE events ADD COLUMN targetStyle TEXT;
PRAGMA user_version=2;
