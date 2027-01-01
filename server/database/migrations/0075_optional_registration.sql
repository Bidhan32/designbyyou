-- Existing submissions retain their review status. Missing IDs cannot be approved.
ALTER TABLE public.registration_identity_reviews
  ALTER COLUMN date_of_birth DROP NOT NULL,
  ALTER COLUMN city DROP NOT NULL,
  ALTER COLUMN country DROP NOT NULL,
  ALTER COLUMN phone DROP NOT NULL,
  ALTER COLUMN id_document DROP NOT NULL,
  DROP CONSTRAINT registration_identity_reviews_status_check,
  ADD CONSTRAINT registration_review_state CHECK (
    (id_document IS NULL AND status = 'not_submitted') OR
    (id_document IS NOT NULL AND status IN ('pending','verified','rejected'))
  );
