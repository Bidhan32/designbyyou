CREATE TABLE public.creator_measurements (
  creator_id uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  measurements_cm jsonb NOT NULL CHECK (jsonb_typeof(measurements_cm)='object'),
  unit text NOT NULL CHECK (unit IN ('cm','in')),
  weight_kg numeric(6,2) CHECK (weight_kg > 0 AND weight_kg <= 1000),
  preferred_size varchar(24),
  fit text CHECK (fit IN ('slim','regular','relaxed','oversized')),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
