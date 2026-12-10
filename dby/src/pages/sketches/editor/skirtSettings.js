export const skirtFields = [
  { key: "length", label: "Length", min: 30, max: 80, initial: 55 },
  { key: "ease", label: "Wearing ease", min: 2, max: 16, initial: 6 },
  { key: "flare", label: "Hem flare", min: 0, max: 60, initial: 25 },
];

export function readSkirt(value) {
  if (!value || !skirtFields.every(({key,min,max}) =>
    Number.isFinite(value[key]) && value[key] >= min && value[key] <= max)) return null;
  return Object.fromEntries(skirtFields.map(({key}) => [key,value[key]]));
}
