"use strict";

// During a rolling deployment, keep registration and reviews available on
// the old schema. Enable public renames once 0059 has preserved existing names.
module.exports = async function registrationNameReady(db) {
  const { rows } = await db.query(
    `SELECT 1 FROM pg_attribute
     WHERE attrelid = 'public.registration_identity_reviews'::regclass
       AND attname = 'registration_name' AND NOT attisdropped`
  );
  return rows.length > 0;
};
