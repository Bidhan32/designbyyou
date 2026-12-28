"use strict";
const lengths = new Set(["height","chest","shoulder","neck","sleeve","upperArm","wrist",
  "back","waist","hips","thigh","inseam","outseam","knee","ankle"]);
const keys = new Set(["cm","unit","weightKg","size","fit","revision"]);
function valid(data) {
  if (!data || Object.keys(data).some(key=>!keys.has(key))) return false;
  const {cm,unit,weightKg,size,fit,revision} = data;
  return Number.isInteger(revision) && revision>=0 && revision<2147483647 &&
    ["cm","in"].includes(unit) && cm && typeof cm==="object" && !Array.isArray(cm) &&
    Object.entries(cm).every(([key,n])=>lengths.has(key) && Number.isFinite(n) && n>=0.01 && n<=500) &&
    (weightKg===null || (Number.isFinite(weightKg) && weightKg>=0.01 && weightKg<=1000 &&
      Number(weightKg.toFixed(2))===weightKg)) &&
    (size===null || (typeof size==="string" && size.length<=24 && size.trim()===size &&
      /[\p{L}\p{N}]/u.test(size) && !/\p{C}/u.test(size))) &&
    [null,"slim","regular","relaxed","oversized"].includes(fit);
}


function bookingSnapshot(data, receiverId) {
  if (data == null) return null;
  const {share, designerId, ...snapshot} = data;
  if (share !== true || designerId !== receiverId || "revision" in snapshot ||
      !valid({...snapshot, revision:0})) return false;
  if (!Object.keys(snapshot.cm).length && !snapshot.size && !snapshot.fit && !snapshot.weightKg) return false;
  return snapshot;
}

module.exports = {valid, bookingSnapshot};
