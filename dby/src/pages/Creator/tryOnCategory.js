// Match known categories and template IDs only. A project title is not a garment type.
const groups={
  tops:["top","tops","t-shirt","t-shirts","tshirt","oversized-tshirt","polo","long-sleeve-tshirt","crop-top","shirt","shirts","hoodie","hoodies","agc-jacket","jacket","jackets","womens-blazer","blazer","sweater","blouse"],
  bottoms:["bottoms","pants","jeans","trousers","shorts","skirt","skirts","suruwal"],
  "one-pieces":["one-pieces","dress","dresses","gown","gowns","jumpsuit","maxi-dress"]
};

export function tryOnCategory(...hints){
  for(const hint of hints){
    const key=String(hint || "").trim().toLowerCase().replace(/[ _]+/g,"-");
    for(const [group,names] of Object.entries(groups))if(names.includes(key))return group;
  }
  return "auto";
}
