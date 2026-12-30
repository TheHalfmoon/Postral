CREATE TABLE brands (
 id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL UNIQUE COLLATE NOCASE
) STRICT;
CREATE TABLE posts (
 brand TEXT NOT NULL REFERENCES brands(id),
 id TEXT NOT NULL UNIQUE,
 account TEXT NOT NULL CHECK(account IN ('x','threads')),
 original TEXT NOT NULL, body TEXT NOT NULL,
 at INTEGER NOT NULL DEFAULT 0,
 state TEXT NOT NULL DEFAULT 'draft'
  CHECK(state IN ('draft','approved','scheduled','claimed','simulated','missed','uncertain','canceled')),
 rev INTEGER NOT NULL DEFAULT 1 CHECK(rev>0),
 lease INTEGER, attempt TEXT UNIQUE,
 PRIMARY KEY (brand,id),
 CHECK((state='claimed')=(lease IS NOT NULL)),
 CHECK(state NOT IN ('scheduled','claimed') OR at>0)
) STRICT;
CREATE INDEX due ON posts(state,at);
CREATE UNIQUE INDEX account_busy ON posts(brand,account) WHERE state='claimed';
CREATE TABLE audit (
 sequence INTEGER PRIMARY KEY, brand TEXT NOT NULL REFERENCES brands(id),
 id TEXT NOT NULL, event TEXT NOT NULL, at INTEGER NOT NULL, rev INTEGER NOT NULL
) STRICT;
CREATE TABLE revisions (
 brand TEXT NOT NULL, id TEXT NOT NULL, rev INTEGER NOT NULL,
 body TEXT NOT NULL, PRIMARY KEY(brand,id,rev),
 FOREIGN KEY(brand,id) REFERENCES posts(brand,id)
) STRICT;
CREATE TRIGGER on_added AFTER INSERT ON posts BEGIN
 INSERT INTO revisions VALUES(NEW.brand,NEW.id,NEW.rev,NEW.body);
 INSERT INTO audit(brand,id,event,at,rev) VALUES(NEW.brand,NEW.id,NEW.state,unixepoch(),NEW.rev);
END;
CREATE TRIGGER on_changed AFTER UPDATE ON posts BEGIN
 INSERT INTO revisions SELECT NEW.brand,NEW.id,NEW.rev,NEW.body WHERE OLD.body<>NEW.body;
 INSERT INTO audit(brand,id,event,at,rev) VALUES(NEW.brand,NEW.id,NEW.state,unixepoch(),NEW.rev);
END;
PRAGMA application_id=1347638354;
PRAGMA user_version=1;
