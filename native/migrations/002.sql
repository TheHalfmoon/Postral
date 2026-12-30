-- Existing UTC schedules have no recorded local origin.
ALTER TABLE posts ADD COLUMN local_zone TEXT;
ALTER TABLE posts ADD COLUMN local_wall TEXT;
ALTER TABLE posts ADD COLUMN offset_seconds INTEGER CHECK (
 (local_zone IS NULL AND local_wall IS NULL AND offset_seconds IS NULL)
 OR (local_zone IS NOT NULL AND length(local_zone)>0
     AND local_wall IS NOT NULL AND length(local_wall)=16
     AND offset_seconds IS NOT NULL AND offset_seconds BETWEEN -86399 AND 86399 AND at>0)
);

-- The simulated audit event is the durable local receipt. Preserve v1 history
-- and link only a terminal event that still matches the saved revision.
ALTER TABLE audit ADD COLUMN attempt TEXT;
UPDATE audit AS a SET attempt=p.attempt FROM posts AS p
 WHERE p.brand=a.brand AND p.id=a.id AND p.rev=a.rev AND p.state=a.event
 AND a.event IN ('claimed','simulated','uncertain') AND p.attempt IS NOT NULL;
CREATE UNIQUE INDEX one_simulation ON audit(brand,id) WHERE event='simulated';
CREATE UNIQUE INDEX one_simulation_per_attempt ON audit(attempt) WHERE event='simulated';
DROP TRIGGER on_changed;
CREATE TRIGGER on_changed AFTER UPDATE ON posts BEGIN
 INSERT INTO revisions SELECT NEW.brand,NEW.id,NEW.rev,NEW.body WHERE OLD.body<>NEW.body;
 INSERT INTO audit(brand,id,event,at,rev,attempt)
 VALUES(NEW.brand,NEW.id,NEW.state,unixepoch(),NEW.rev,NEW.attempt);
END;
PRAGMA user_version=2;
