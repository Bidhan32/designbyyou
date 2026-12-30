// Recipe keys are persisted as part of each stroke. Keep them independent of display names.
const families={
  "Cotton & linen":[
    ["poplin","Cotton poplin","80a4ae"],["muslin","Muslin","dac9ab"],["canvas","Canvas","99805c"],
    ["oxford","Oxford cloth","6584a8"],["voile","Cotton voile","e08f86"],["seersucker","Seersucker","7594b0"],
    ["cord","Corduroy","a55937"],["chambray","Chambray","527e99"],["waffle","Waffle cotton","b68869"],
    ["slub","Slub cotton","758a65"]],
  Silk:[
    ["mulberry","Mulberry silk","6c315a"],["raw","Raw silk","c88738"],["dupion","Silk dupion","a44a58"],
    ["habotai","Habotai","79aea6"],["crepe","Silk crêpe","ab5680"],["taffeta","Silk taffeta","275a88"],
    ["shantung","Shantung","ae804a"],["shot","Shot silk","355681"]],
  Satin:[
    ["bridal","Bridal satin","dfcbb9"],["stretch","Stretch satin","903744"],["matte","Matte satin","617c6a"],
    ["baronet","Baronet satin","6d5688"],["peau","Peau de soie","d19177"],["hammered","Hammered satin","86794a"]],
  Denim:[
    ["indigo","Raw indigo","223550"],["selvedge","Selvedge stripe","354a69"],["faded","Vintage fade","7793a8"],
    ["black","Black denim","333238"],["stripe","Hickory stripe","496480"],["patch","Patchwork denim","466788"]],
  Wool:[
    ["cashmere","Cashmere","b7947a"],["merino","Merino","48674c"],["flannel","Flannel","746e78"],
    ["felt","Felt","9c3a3d"],["herringbone","Herringbone","705b49"],["houndstooth","Houndstooth","292630"],
    ["tartan","Wool tartan","932f3a"],["mohair","Mohair","d597ac"],["gabardine","Gabardine","656345"]],
  Knitwear:[
    ["jersey","Jersey","648a89"],["cable","Cable knit","c49a75"],["seed","Seed stitch","976584"],
    ["crochet","Open crochet","d8bca1"],["purl","Purl knit","91544d"],["fisher","Fisherman's rib","486076"],
    ["basket","Basket knit","6a886e"],["pointelle","Pointelle","cf909a"],["argyle","Argyle","48586a"],
    ["marl","Marled knit","7e6968"],["waffleknit","Honeycomb knit","ab7739"]],
  Velvet:[
    ["velour","Velour","3b3666"],["devore","Burnout velvet","702a52"],["panne","Panne velvet","256155"],
    ["emboss","Embossed velvet","74333c"],["silkvelvet","Silk velvet","314471"],["ribvelvet","Ribbed velvet","663847"]],
  Leather:[
    ["suede","Suede","9f6845"],["patent","Patent leather","641d32"],["croc","Croc emboss","4b4734"],
    ["quilt","Quilted leather","64312c"],["pebble","Pebbled leather","52352d"],["snake","Snakeskin","906d55"],
    ["perf","Perforated leather","543e34"],["braid","Woven leather","92522e"],["nappa","Nappa","633d43"]],
  Lace:[
    ["chantilly","Chantilly lace","383043"],["guipure","Guipure lace","eed5a9"],["eyelet","Eyelet lace","f4ead7"],
    ["scallop","Scalloped lace","d8bb98"],["daisy","Daisy lace","ffe7d4"],["geo","Geometric lace","8c627f"],
    ["fan","Fan lace","ecd5db"]],
  Sheer:[
    ["fishnet","Fishnet","292139"],["dotted","Dotted tulle","b66286"],["illusion","Illusion mesh","d79a80"],
    ["stripeveil","Striped voile","827599"],["sparkle","Sparkle organza","5aa2a0"]],
  Embroidery:[
    ["petal","Garden embroidery","a93658"],["gold","Goldwork","c99537"],["cross","Cross stitch","993041"],
    ["sprig","Fern sprig","538064"],["star","Star embroidery","c48837"],["knot","French knots","db7887"],
    ["loop","Chain embroidery","46a1a0"],["mirror","Mirror work","d8934b"],["wreath","Floral wreath","b65e8f"],
    ["cutwork","Cutwork","eedccd"]],
  Jewels:[
    ["baguette","Baguette crystals","79b9c3"],["pearls","Pearl clusters","fbe2c3"],["disc","Paillettes","c9809f"],
    ["bugle","Bugle beads","487d92"],["starburst","Starburst gems","d0a653"],["opal","Opal drops","947fc6"],
    ["goldmesh","Gold mesh","c99237"],["confetti","Confetti foil","cb7757"]],
  Prints:[
    ["polka","Polka dots","953c4b"],["gingham","Gingham","558ac0"],["stripeprint","Breton stripes","29466a"],
    ["paisley","Paisley","784d79"],["flower","Botanical floral","316354"],["ditsy","Ditsy flowers","98546c"],
    ["leopard","Leopard spots","b87b40"],["zebra","Zebra stripes","282734"],["chevron","Chevron","4e7986"],
    ["checker","Checkerboard","363441"],["terrazzo","Terrazzo","d79a89"],["wave","Abstract waves","49749a"],
    ["ikat","Ikat diamonds","295d74"],["pin","Pinstripe","303b58"],["sun","Sun medallions","a44830"]],
  Traditional:[
    ["dhaka","Dhaka diamonds","b83d3b"],["banarasi","Banarasi floral","8a2145"],["brocade","Brocade","3b5144"],
    ["jacquard","Jacquard","784869"],["bandhani","Bandhani dots","ac3528"],["phulkari","Phulkari flowers","ba4832"],
    ["patola","Patola checks","843747"],["ajrak","Ajrak stars","293f62"],["zari","Zari stripes","256052"],
    ["batik","Batik petals","314979"]],
};
const groups={};
for(const [family,ids] of Object.entries({
  "Cotton & linen":"linen cotton",Silk:"silk charmeuse",Satin:"satin duchess",Denim:"denim stonewash acidwash distress",
  Wool:"tweed",Knitwear:"knit",Velvet:"velvet crushed",Leather:"leather",Metallic:"metallic"
}))for(const id of ids.split(" "))groups[id]=family;
export const originalFamily=(id,family)=>groups[id]||(family==="Finishes"?"Metallic":family);
export const familyNames=[...Object.keys(families),"Metallic"];
const open=new Set(["crochet","pointelle","devore","perf","fishnet"]);
export const expanded=Object.entries(families).flatMap(([family,entries])=>
  entries.map(([recipe,name,tone])=>({
    id:"weave-"+recipe,recipe,name,color:"#"+tone,family,group:"Fabrics",size:96,spacing:1,opacity:1,
    openwork:open.has(recipe)||["Lace","Embroidery","Jewels"].includes(family)
  })));
