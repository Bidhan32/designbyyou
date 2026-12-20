-- Keep the name used for identity review independent of later profile edits.
ALTER TABLE public.registration_identity_reviews ADD COLUMN registration_name varchar(255);

UPDATE public.registration_identity_reviews AS r
SET registration_name = u.full_name
FROM public.users AS u
WHERE u.id = r.user_id;
