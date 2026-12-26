ALTER TABLE public.design_images ADD COLUMN image_label text
  CHECK (image_label IN ('Sketch','Final design','Front','Back','Detail','Other'));
