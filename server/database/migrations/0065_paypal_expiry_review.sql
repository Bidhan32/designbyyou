ALTER TABLE public.admin_activity DROP CONSTRAINT admin_activity_action_check,
  ADD CONSTRAINT admin_activity_action_check CHECK (action IN
  ('designer_review','account_status','account_role','bank_verification','manual_payout',
   'showcase_publish','project_tracking','paypal_expiry_review'));
