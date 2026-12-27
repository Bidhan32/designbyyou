CREATE TABLE public.technical_pack_history (
  pack_id uuid NOT NULL REFERENCES public.creator_technical_packs(id) ON DELETE CASCADE,
  revision integer NOT NULL,
  saved_at timestamptz NOT NULL,
  document jsonb NOT NULL,
  PRIMARY KEY(pack_id,revision)
);

CREATE FUNCTION public.archive_pack_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO public.technical_pack_history(pack_id,revision,saved_at,document)
    VALUES(OLD.id,OLD.revision,OLD.updated_at,OLD.document);
  DELETE FROM public.technical_pack_history WHERE pack_id=OLD.id AND revision<=OLD.revision-20;
  RETURN NEW;
END;
$$;
CREATE TRIGGER archive_pack_revision BEFORE UPDATE OF document ON public.creator_technical_packs
FOR EACH ROW EXECUTE FUNCTION public.archive_pack_revision();

CREATE TABLE public.booking_pack_reviews (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id uuid NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  revision integer NOT NULL CHECK (revision>=1),
  actor text NOT NULL CHECK(actor IN ('creator','designer')),
  action text NOT NULL CHECK(action IN ('share','comment','changes','ready','approve')),
  note text NOT NULL DEFAULT '' CHECK(length(note)<=1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  document jsonb,
  CHECK ((action='share')=(document IS NOT NULL))
);
CREATE INDEX booking_pack_reviews_latest ON public.booking_pack_reviews(booking_id,id DESC);
CREATE UNIQUE INDEX booking_pack_reviews_versions ON public.booking_pack_reviews(booking_id,revision) WHERE action='share';
