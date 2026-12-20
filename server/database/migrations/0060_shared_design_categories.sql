-- Backfill only exact, unique matches. Casual was a preselected designer default.
WITH matches AS (
  SELECT lower(trim(name)) AS label, (array_agg(id))[1] AS id
  FROM design_categories WHERE is_active
  GROUP BY lower(trim(name)) HAVING count(*) = 1
)
UPDATE designs d SET category_id = m.id
FROM matches m, users u
WHERE d.category_id IS NULL AND d.owner_id = u.id
  AND u.role IN ('designer', 'creator')
  AND lower(trim(d.style_category)) = m.label
  AND (u.role <> 'designer' OR m.label <> 'casual');

WITH styles AS (
  SELECT lower(trim(name)) AS label, (array_agg(id))[1] AS id
  FROM showcase_discovery_terms WHERE is_active AND group_type = 'style'
  GROUP BY lower(trim(name)) HAVING count(*) = 1
)
INSERT INTO design_showcase_terms (design_id, term_id, created_at)
SELECT d.id, s.id, NOW() FROM designs d
JOIN users u ON u.id = d.owner_id
JOIN styles s ON lower(trim(d.style_category)) = s.label
WHERE u.role = 'designer' AND s.label <> 'casual'
  AND NOT EXISTS (
    SELECT 1 FROM design_showcase_terms dst
    JOIN showcase_discovery_terms t ON t.id = dst.term_id
    WHERE dst.design_id = d.id AND t.group_type = 'style'
  )
ON CONFLICT DO NOTHING;
