import Walkthrough from "../../../components/Walkthrough";

const step=(target,text,click=false,hint)=>({target,text,click,hint});
const mark=(id,...args)=>step('[data-guide="'+id+'"]',...args);
const guide=(id,group,title,description,...steps)=>({id,group,title,description,steps});
const file=step('[title="File menu"]',"Open File to see the project commands.",true);
const brushes=mark("brushes","Open Fashion brushes. On a phone, tap Brushes in the bottom toolbar.",true);
const useBrush=mark("use-brush","Adjust the size and spacing, then select Use brush.",true);
const paint=mark("canvas","Draw on an unlocked layer. Use Undo if you want to remove the last stroke.");
const return2D=step('[data-guide="back"],[aria-label="Fashion Editor viewing mode"] button:first-child',
  "Choose Back to 2D or 2D canvas to return to your drawing.");
const studioHint="Select a 3D garment in 2D first. On a phone, tap Back to 2D.";
const orbit=mark("model","Drag to rotate the garment. Pinch or scroll to zoom. Minimize this guide for a clear view.",false,studioHint);
const categories=step('[aria-label="Brush category"]',"Choose Fabrics for lace and mesh, Shading for shadows, or Trims for a repeated detail.");
const layers=mark("mask-layers","Use a separate layer for each fabric. Select a layer before changing its outline or print.");
const finishMask=mark("mask-apply","Check the preview and apply when ready. Finish any open outline first.");
const fabric=mark("fabric","Choose your fabric image. Adjust its scale and rotation to fit the selected area.");
const model=mark("3d","Select a garment marked 3D, then switch to 3D view.",true);
const basics="Getting started",drawing="Drawing & fabric",details="Accessories & 3D",projects="Projects";
function editorTopics(role,mode,tools,selected,empty){
  const tool=(key,text)=>step('[data-tool="'+tools[key]+'"]',text,true);
  const in3D=mode==="3d";
  const addGarment=[
    tool("CLOTHING","Open the garment library from the tools."),
    mark("tile","Choose a template. Look for 2D and 3D if you want to rotate it later.",true,"Clear filters to see available garments."),
    mark("place","Tap Place on canvas. If disabled, check that your layer is visible and unlocked.",true),
    mark("canvas","Wait for the template to load, then tap the canvas once to insert it. Select Next when you see your garment.")
  ];
  const enter=in3D?[]:[...(empty?addGarment:[]),model];
  const studio=[
    guide("rotate",details,"Inspect a 3D garment","Rotate, zoom and return to the canvas",...enter,orbit,return2D),
    guide("hardware",details,"Attach 3D hardware","Zippers, snaps, buttons and stitch rows",...enter,
      mark("hardware","Open 3D hardware on an editable garment.",true,studioHint),
      step('[aria-label="Hardware type"]',"Choose a detail. Use a zipper to try the opening control."),
      mark("pin","Tap Place to start positioning the detail.",true),
      mark("model","Tap once for a button or snap. For a zipper or stitch row, tap two points on the same surface."),
      step('[aria-label="Placed detail"]',"Tap the detail or select it here. Change colour, size or zipper opening. Release each slider to apply."),
      mark("move","Move replaces the position. Duplicate keeps the original. Tap the new location, then choose Done.")),
    guide("reshape",details,"Reshape a garment","Change the silhouette with a 3D brush",...enter,
      mark("reshape","Choose Reshape 3D, then adjust the brush radius.",true,studioHint),
      mark("model","Drag a small area of the garment. Use short pulls for finer control."),
      mark("reshape","Choose Done to return to normal controls. Undo reverses a pull."))
  ];
  if(in3D)return [...studio,guide("return",basics,"Back to drawing","Find the 2D editor and its guides",return2D)];
  return [
    guide("garment",basics,"Start with a garment","Browse the clothing library and place a template",
      ...addGarment,mark("canvas","Choose Select to move the garment. Drag its handles to resize it.")),
    guide("upload",basics,"Upload an image","Add a sketch or clothing photo",file,
      mark("upload","Choose Add image and select a file. Use an unlocked, visible layer.",true),
      mark("canvas","When the image is ready, tap the canvas once to insert it. Then select it to move, resize or apply a mask.")),
    guide("draw",basics,"Draw and navigate","Pencil, eraser, undo, pan and zoom",
      tool("PENCIL","Choose Pencil or Draw."),paint,
      step('[title="Undo"]',"Undo reverses your last action. To erase part of a stroke, select Eraser from the toolbar or More."),
      step('[data-tool="'+tools.PAN+'"],[data-guide="more-tools"]',"Select Pan to move without drawing. On a phone, choose More, then Pan."),
      step('[title="Fit document"]',"Pinch or scroll to zoom. Fit brings the entire document back into view.")),
    guide("layers",basics,"Organize layers","Add, hide or lock parts of your design",
      step('[title="Open the Layers panel"],[data-guide="layers"]',"Open Layers.",true),
      mark("add-layer","Add a layer for new work. Select its row to draw there. Lock finished layers to protect them.")),
    guide("mask",drawing,"Apply a pattern mask","Outline a region or cover the whole garment",
      ...(empty?addGarment:!selected?[tool("SELECT","Choose Select."),mark("canvas","Select one unlocked garment or uploaded image. If the canvas is empty, start with a garment first.")]:[]),
      tool("PATTERN_MASK","Open Pattern Mask on your selected item."),
      step('[data-guide="coverage"],[aria-label="Draw fabric selection"]',"On a template choose Custom outline, Select regions or Whole garment. On a photo use Outline, Brush or Erase.",false,"Select an unlocked image or editable garment, then tap Pattern Mask."),
      step('[aria-label="Garment fabric preview"],[aria-label="Draw fabric selection"]',"Draw inside the area or tap corners. On an uploaded image, finish the outline. Skip drawing for a whole garment."),
      fabric,layers,finishMask),
    guide("paint",drawing,"Use fashion brushes","Lace, mesh, shading and repeated trims",brushes,categories,
      mark("presets","Pick a preview. For stitches and zippers, adjust the style and placement controls."),useBrush,paint),
    guide("custom",drawing,"Paint with your own fabric","Import a textile image as a brush",brushes,
      mark("fabric-import","Choose a clear fabric photo. A seamless swatch works best for repeating patterns."),
      useBrush,paint),
    guide("trim",details,"Place a flat accessory","Buttons, zips, chains and stitches",
      mark("accessories","Tap Accessories in the bottom toolbar or the left sidebar.",true),
      mark("trim-types","Choose a type and adjust the style, colour and size."),
      step('[aria-label="Trim preview"]',"Check the preview. When a garment panel is available, choose where to place the detail."),
      mark("trim-place","Add to garment or place on canvas when ready.")),
    ...studio,
    ...(role==="guest"?[guide("access",projects,"Keep your work","Sign in for saving and downloads",
      step('[title="Save this design to My Projects"]',"Sign in to save, download or share. The guide never submits your work."))]:[
      guide("save",projects,"Save and reopen","Cloud projects and local backups",
        step('[title="Save this design to My Projects"]',"Save to My Projects and wait for cloud confirmation."),
        file,mark("download","Download the project file for a local editable backup."),
        step('[data-guide="projects"],[data-guide="my-projects"]',"My projects opens your folders. Choose Fashion Editor projects to reopen a saved design.")),
      guide("export",projects,"Export or publish","PNG download and Showcase sharing",file,
        mark("export","Export PNG creates a flat image. Use Download project file to keep editable layers."),
        mark("publish","Share to Showcase opens a review form. Check your title, category and visibility before publishing.")),
      ...(role==="creator"?[guide("preview","Creator tools","Preview with AI","Find AI Preview and Sketch to Image",file,
        mark("ai","AI Preview opens the preview screen. Review the cost before generating. The guide never spends credits."),
        step('[data-guide="workspace"],[data-guide="ai-menu"]',"Find Design workspace and Sketch to Image in AI tools or the mobile File menu. Save your project first."))]:[])
    ])
  ];
}

export default function EditorGuide({role,prefs,tools,selected,empty,mode,onClose,initialGuide}) {
  return <Walkthrough initialGuide={initialGuide} role={role} scope={mode==="3d"?"3d":"editor"} title="Learn Fashion Editor" topics={editorTopics(role,mode,tools,selected,empty)}
    prefs={prefs} onClose={onClose}/>;
}
