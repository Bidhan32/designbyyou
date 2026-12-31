// Stable IDs are stored in projects, favourites and pinned garment details.
// The classic plain style keeps its original ID.
const families={
  wrap:["Lace-up heels","Low wrap heel","Gladiator heel"],
  pump:["Pumps","Kitten pump","Block pump"],
  flat:["Ballet flats","Pointed ballerina","Square ballet flat"],
  boot:["Ankle boots","Chelsea boot","Chunky ankle boot"],
  sandal:["Sandals","Slim sandal","Flatform sandal"],
  loafer:["Loafers","Tapered loafer","Lug loafer"],
  platform:["Platform heels","Slim platform","Block platform"],
  high:["High-tops","Mid-top","Court high-top"],
  western:["Western boots","Western short boot","Ranch boot"],
  trainer:["Sneakers","Track sneaker","Chunky sneaker"],
};
const details={plain:"",beads:"Beaded",cross:"Crisscross",stripe:"Twin stripe",stud:"Studded",band:"Contrast band"};
const colours=["#693249","#ead8b3","#27374d","#ab5432","#282633","#457d76",
  "#be6b69","#6c5068","#834930","#283d35","#d1ae88","#596996",
  "#30323a","#895960","#765339","#365769","#852c3e","#c18c51"];
export const shoeFamilies=Object.entries(families).map(([base,[name]])=>({base,name}));
export const shoeStyles=Object.entries(families).flatMap(([base,[family,slim,bold]],i)=>
  ["classic","slim","bold"].flatMap((profile,j)=>Object.entries(details).map(([detail,label],k)=>({
    id:j||k?[base,profile,detail].join("-"):base,base,family,profile,detail,
    silhouette:[null,slim,bold][j],label,colour:colours[(i*5+j*6+k)%colours.length],
  }))));
const byId=new Map(shoeStyles.map(style=>[style.id,style]));
export const shoeStyle=id=>byId.get(id);
