ALTER TABLE creator_runway_photos ADD COLUMN active boolean NOT NULL DEFAULT true;
WITH ranked AS (
  SELECT id, row_number() OVER (PARTITION BY creator_id ORDER BY slot) AS position
  FROM creator_runway_photos
)
UPDATE creator_runway_photos SET active=false FROM ranked
WHERE creator_runway_photos.id=ranked.id AND ranked.position>1;
CREATE UNIQUE INDEX creator_runway_one_active_photo ON creator_runway_photos(creator_id) WHERE active;
