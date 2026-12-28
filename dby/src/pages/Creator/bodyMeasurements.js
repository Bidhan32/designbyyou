// Tape paths use the guide's 180 x 320 viewBox.
export const measures = [
  ["height","Height","Stand barefoot against a wall. Measure from the floor to the top of your head.","M13 6H25M19 6V313M13 313H25"],
  ["chest","Chest / bust","Wrap the tape around the fullest part of your chest, keeping it level across your back.","M62 80Q90 86 118 80"],
  ["shoulder","Shoulder width","Measure across your upper back from one shoulder tip to the other.","M53 55Q90 47 127 55"],
  ["neck","Neck","Wrap the tape around the base of your neck where a collar sits.","M79 43Q90 48 101 43"],
  ["sleeve","Sleeve length","With your elbow slightly bent, measure from the shoulder tip over the elbow to the wrist.","M128 55L141 109L152 154"],
  ["upperArm","Upper arm","Measure around the widest part of your relaxed upper arm.","M120 86L138 82"],
  ["wrist","Wrist","Wrap the tape just above the wrist bone.","M143 155L156 152"],
  ["back","Back length","On your back, measure from the base of the neck down to your natural waist.","M90 44V115M84 44H96M84 115H96"],
  ["waist","Waist","Measure around your natural waist, between the bottom of your ribs and the top of your hips.","M69 114Q90 118 111 114"],
  ["hips","Hips","Stand with feet together. Measure level around the fullest part of your hips and seat.","M60 146Q90 152 120 146"],
  ["thigh","Thigh","Wrap the tape around the widest part of one upper thigh.","M92 176L121 174"],
  ["inseam","Inseam","Measure down the inside of your leg from the crotch to your ankle bone.","M91 164L97 226L101 295"],
  ["outseam","Outseam","Measure down the outside of your leg from your natural waist to your ankle bone.","M112 114Q128 152 119 195L116 230L114 295"],
  ["knee","Knee","Measure around the centre of your kneecap with your leg slightly bent.","M97 225H117"],
  ["ankle","Ankle","Wrap the tape just above your ankle bone.","M101 293H114"]
];

export const formatLength = (cm,unit) => cm == null ? "" : String(Number((cm/(unit==="in"?2.54:1)).toFixed(2)));

export function inputValues(saved) {
  return Object.fromEntries(measures.map(([key])=>[key,formatLength(saved.cm[key],saved.unit)]));
}

function number(text, label, max) {
  const clean=text.trim().replace(",",".");
  if (!clean) return null;
  const value=Number(clean);
  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(clean) || value<=0 || value>max)
    throw Error(label+" must be greater than zero and at most "+max+", with up to two decimal places.");
  return value;
}

// Keep original centimetres for untouched values even after repeated unit changes.
export function readLengths(values,original,unit) {
  const cm={};
  for (const [key,label] of measures) {
    if (values[key]===formatLength(original[key],unit)) {
      if(original[key]!=null) cm[key]=original[key];
      continue;
    }
    const n=number(values[key],label+" ("+unit+")",unit==="cm"?500:196.85);
    if(n!=null) cm[key]=Number((n*(unit==="cm"?1:2.54)).toFixed(4));
  }
  return cm;
}

export function readPreferences(weight,size,fit) {
  const value=size.trim();
  if (value && (!/[\p{L}\p{N}]/u.test(value) || /\p{C}/u.test(value) || value.length>24))
    throw Error("Enter a preferred size such as M or UK 12.");
  return {weightKg:number(weight,"Weight (kg)",1000),size:value||null,fit:fit||null};
}
