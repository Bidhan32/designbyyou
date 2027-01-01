const path=require("node:path");
const {Pool}=require("pg");
const {connectionConfig}=require("../database/schema-tools.cjs");
const {loadMigrations,migrationStatus,applyMigrations}=require("../database/migration-engine.cjs");

async function ensureTracking(client) {
  const migrations=loadMigrations(path.join(__dirname,"../database/migrations"));
  const {pending}=await migrationStatus(client,migrations);
  const allowed=["0061_booking_tracking.sql","0062_tracking_notifications.sql","0063_project_updates.sql","0064_paypal_expiry_checks.sql","0065_paypal_expiry_review.sql","0066_shared_tryon_allowance.sql",
    "0067_design_gallery_labels.sql","0068_ai_credit_packs.sql","0069_credit_payment_checks.sql","0070_technical_pack_reviews.sql","0071_guest_image_trials.sql","0072_guest_image_signup.sql","0073_creator_measurements.sql","0074_booking_measurements.sql","0075_optional_registration.sql"];
  if (pending.some(name=>allowed.includes(name))) {
    if (pending.some(name=>!allowed.includes(name))) throw new Error("Unrelated migrations pending. Review db:status before deploying.");
    await applyMigrations(client,migrations);
  }
  const {rows:[state]}=await client.query(`SELECT to_regprocedure('public.shared_tryon_usage(uuid)') IS NOT NULL AND
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='guest_image_trials' AND column_name='claimed_by') AND
    to_regclass('public.booking_pack_reviews') IS NOT NULL AND
    to_regclass('public.booking_measurements') IS NOT NULL AND
    to_regclass('public.creator_measurements') IS NOT NULL AND
    to_regclass('public.technical_pack_history') IS NOT NULL AND
    to_regclass('public.ai_credit_checks_due') IS NOT NULL AND
    to_regprocedure('public.pack_balance(uuid)') IS NOT NULL AND
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='design_images' AND column_name='image_label') AND
    to_regclass('public.paypal_expiry_checks') IS NOT NULL AND
    to_regclass('public.project_tracking_summary') IS NOT NULL AND
    to_regclass('public.booking_tracking_events') IS NOT NULL AND
    (SELECT count(*) FROM pg_trigger WHERE tgenabled IN ('O','A') AND
      ((tgrelid='public.bookings'::regclass AND tgname='booking_tracking_milestone') OR
       (tgrelid=to_regclass('public.booking_tracking_events') AND tgname='booking_tracking_mail'))) = 2 AS ready`);
  if (!state.ready) throw new Error("Tracking, gallery or credit pack schema is incomplete.");
}

async function run() {
  const pool=new Pool(connectionConfig());
  try {
    const client=await pool.connect();
    try { await ensureTracking(client); } finally { client.release(); }
  } finally { await pool.end(); }
}

if (require.main===module && process.env.RAILWAY_SERVICE_ID) {
  run().catch(error=>{
    console.error("Booking tracking prestart failed.",error.code || error.message);
    process.exitCode=1;
  });
}
module.exports={ensureTracking};
