CREATE TABLE creator_runway_project_fronts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id bigint NOT NULL REFERENCES editor_projects(id) ON DELETE CASCADE,
  object_key text NOT NULL,
  appearance text NOT NULL,
  image bytea NOT NULL,
  thumbnail bytea NOT NULL,
  UNIQUE (project_id, object_key)
);

CREATE VIEW runway_project_garments AS
SELECT p.owner_id, p.id AS project_id, p.title, obj.key AS object_key,
       garment.model, garment.colours, garment.artwork,
       md5(jsonb_build_array(garment.model, garment.colours, garment.artwork)::text) AS appearance
FROM editor_projects p
CROSS JOIN LATERAL jsonb_each(CASE WHEN jsonb_typeof(p.project_data->'objects')='object'
  THEN p.project_data->'objects' ELSE '{}'::jsonb END) obj
CROSS JOIN LATERAL (SELECT obj.value #>> '{metadata,clothingTemplateId}' AS model,
  obj.value #> '{metadata,clothingColours}' AS colours,
  obj.value #> '{metadata,clothingArtwork}' AS artwork) garment
WHERE garment.model IS NOT NULL AND obj.value->>'visible' IS DISTINCT FROM 'false';
