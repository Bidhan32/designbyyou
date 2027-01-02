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
  const imageMask=[
    tool("SELECT","Select an uploaded image on a visible, unlocked layer."),
    tool("PATTERN_MASK","Open Pattern Mask for the image."),
    step('[aria-label="Draw fabric selection"]',"Trace an area, or tap Detect garment. Check the selection edges.",false,"Use an uploaded image. Templates have different controls.")
  ];
  const enter=in3D?[]:[...(empty?addGarment:[]),model];
  const studio=[
    guide("panel",drawing,"Apply fabric to panels","2D or 3D parts, repeat size, angle and opacity",
      ...(in3D?[orbit]:empty?addGarment:[]),
      step('[aria-label="Select 2D clothing regions"],[aria-label="Garment region checkboxes"],[data-guide="model"]',
        "Select an editable garment. Choose panels in its options. In 3D use One part or Selected parts.",false,"Open garment options or region controls first."),
      step('[aria-label="Batch 2D artwork type"],[aria-label="Artwork type"],[aria-label="Artwork to selected regions"]',"Select Pattern under artwork.",false,"Expand the artwork controls for your garment."),
      mark("panel-fabric","Open Choose fabric.",true,"Select Pattern to see the library."),
      step('[aria-label="Search fabrics"]',"Pick a fabric. Adjust repeat size, angle and opacity. Check the panel count before applying.")),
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
      step('[title="Undo"]',"Undo reverses your last action. To erase part of a stroke, select Eraser from the toolbar or All tools."),
      step('[data-tool="'+tools.PAN+'"],[data-guide="more-tools"]',"Select Pan to move without drawing. On a phone, choose All tools, then Pan."),
      step('[title="Fit document"]',"Pinch or scroll to zoom. Fit brings the entire document back into view.")),
    guide("layers",basics,"Organize layers","Add, hide or lock parts of your design",
      step('[title="Open the Layers panel"],[data-guide="layers"]',"Open Layers.",true),
      mark("add-layer","Add a layer for new work. Select its row to draw there. Lock finished layers to protect them.")),
    guide("clone",drawing,"Clone Stamp","Sample and copy parts of a drawing or fabric",
      step('[data-guide="clone"],[data-guide="more-tools"]',"Open Clone Stamp. On mobile choose All tools, then Clone Stamp.",false,"Add artwork on a visible, unlocked layer first."),
      mark("clone-canvas","Pick source and tap the detail to sample. Paint elsewhere to copy it. Brush settings includes masks, rotation and scale.",false,"Choose Clone Stamp from All tools or the drawing tools."),
      mark("clone-apply","Apply adds a Clone Stamp layer. Each stroke can be selected. Save your project to keep it.")),
    guide("blending",drawing,"Preview layer blend modes","Advanced modes, opacity and comparison",
      step('[title="Open the Layers panel"],[data-guide="layers"]',"Open Layers. Choose a visible, unlocked layer with artwork above another design layer.",true),
      mark("blend","Open Preview blend modes.",true,"Select a layer containing artwork."),
      mark("blend-options","Choose Advanced in Blend group. Tap a sample. Use Blend strength for the effect and Opacity for visibility. Compare original, then Show preview and Apply.")),
    guide("textures",drawing,"Fit a fabric texture","Perspective, repeat, single print, grain and noise",
      ...imageMask,mark("textures","Choose fabric imports a print. Try a preset or use Single print and Fit print to selection. Follow folds adjusts the drape. Adjust perspective lets you drag four corners. Choose Done, then set Noise amount."),finishMask),
    guide("finishes",drawing,"Premium fabric effects","Silk sheen, velvet, foil, iridescence and glitter",
      ...imageMask,mark("finishes","Use existing artwork as base keeps your original colours. Pick a finish, then adjust strength and light direction."),finishMask),
    guide("mask",drawing,"Apply a pattern mask","Outline a region or cover the whole garment",
      ...(empty?addGarment:!selected?[tool("SELECT","Choose Select."),mark("canvas","Select one unlocked garment or uploaded image. If the canvas is empty, start with a garment first.")]:[]),
      tool("PATTERN_MASK","Open Pattern Mask on your selected item."),
      step('[data-guide="coverage"],[aria-label="Draw fabric selection"]',"On a template choose Custom outline, Select regions or Whole garment. On a photo use Outline, Brush or Erase.",false,"Select an unlocked image or editable garment, then tap Pattern Mask."),
      step('[aria-label="Garment fabric preview"],[aria-label="Draw fabric selection"]',"Draw inside the area or tap corners. On an uploaded image, finish the outline. Skip drawing for a whole garment."),
      fabric,layers,finishMask),
    guide("inside",drawing,"Stay Inside","Keep brush strokes inside a garment or outline",brushes,useBrush,
      mark("stay-inside","Auto follows outlines and photos. Choose Stay Inside to block strokes outside them, or Free Paint for unrestricted drawing. In advanced Options choose Smooth or Precise. Inset leaves a narrow safety margin.",false,"Select a brush in the 2D canvas and exit focus mode."),
      mark("canvas","Start on visible fabric. Try Tight for overlaps. For identical colours, use the Pen to divide the fabrics edge to edge. Paint separate visible sections one at a time.")),
    guide("paint",drawing,"Use fashion brushes","Lace, mesh, shading and repeated trims",brushes,categories,
      mark("presets","Pick a preview. For stitches and zippers, adjust the style and placement controls."),useBrush,paint),
    guide("custom",drawing,"Paint with your own fabric","Import a textile image as a brush",brushes,
      mark("fabric-import","Choose a clear fabric photo. A seamless swatch works best for repeating patterns."),
      useBrush,paint),
    guide("stylus",basics,"Draw with a finger or stylus","Stylus only, palm rejection and touch",
      tool("PENCIL","Choose Pencil. Check your layer is visible and unlocked."),
      step('[title^="Stylus only"],[title="Toggle tool options"]',"Open tool options. Turn off Stylus only for finger strokes. With it on, use a pen or mouse."),paint),
    guide("clip",drawing,"Clip paint to a layer","Clipping masks and selected objects",
      step('[title="Open the Layers panel"],[data-guide="layers"]',"Open Layers and select a visible base.",true),
      mark("clip-paint","Clip paint to layer confines your drawing to the visible base. You can also clip to a selected object.",false,"Select a visible layer containing artwork."),paint),
    guide("shade",drawing,"Add shadows and highlights","Shading, blend modes and softness",brushes,
      step('[aria-label="Brush category"]',"Choose Shading."),
      mark("presets","Select a style. Try Multiply for shadows or Screen for highlights. Adjust softness and opacity."),useBrush,paint),
    guide("compare",projects,"Compare design changes","Before and after snapshots",
      mark("more-tools","Open All tools. Set before view captures your starting point.",true),
      mark("compare-view","Choose Set before view. After editing, return here to Compare changes. Save your project first to keep the before view in this browser.")),
    guide("builder",basics,"Build a garment","Mix sleeves, cuffs and garment components",
      tool("CLOTHING","Open the garment library."),mark("builder","Choose Garment Builder.",true),
      step('[aria-label="Garment components"]',"Adjust the cut. Choose sleeves before cuffs. Review both sides before placing.")),
    guide("back",basics,"Go back or undo","Close a panel or reverse an edit",
      step('[title="Undo"]',"Undo reverses the latest edit."),
      step('[aria-label="Back"]',"Back closes open controls first. Save important changes before leaving the editor.")),
    guide("remove",basics,"Delete selected items","Remove a stroke, object or accessory safely",
      tool("SELECT","Choose Select."),mark("canvas","Select the item to remove."),
      step('[title="Open the Layers panel"],[data-guide="layers"]',"Open Layers. Check that the item and layer are unlocked.",true),
      mark("delete-selection","Check the selection count before choosing Delete selected. Undo can reverse the edit.",false,"Select an item on an unlocked layer first.")),
    guide("cutout",drawing,"Select & Crop","Extract and place an editable piece",file,
      mark("cutout","Choose Select & Crop.",true),step('[aria-label="Select and embellish"]',"Open File > Select & Crop. Choose Detect garment, then tap a section or refine with Lasso. Use Add or Subtract to refine it. Preview, then Copy & Place. Select the new layer to resize or rotate.")),
    guide("glitter",drawing,"Glitter & Crystals","Draw sparkles and borders",file,
      mark("glitter","Choose Glitter.",true),step('[aria-label="Select and embellish"]',"Open File > Glitter. Choose a crystal and finish. Draw a curve or use Select & Crop to define a boundary, then Glitter > Outline > Apply Outline. Choose Place glitter.")),
    guide("inspiration",drawing,"Create an inspiration piece","Cutouts, colours, fabric brushes and Liquify",file,
      mark("inspiration","Open Inspiration Studio.",true),
      step('[aria-label="Inspiration Studio"]',"Choose a photo. Trace the part to keep or choose Whole image. Adjust the finish, then add an editable piece or save a fabric brush.")),
    guide("fabrics",drawing,"Explore the fabric library","Search fabrics, favourites, recent, shine and thread density",brushes,
      step('[aria-label="Brush category"]',"Choose Fabrics."),
      step('[aria-label="Search fabrics"]',"Search by name or browse by fabric type. My Fabrics shows project uploads.",false,"Select Fabrics first."),
      mark("presets","Choose a swatch. Star a favourite or open Fabric finish to adjust shine, density and spacing."),useBrush,paint),
    guide("ruffles",details,"Add ruffles","Follow a garment seam or place a custom fabric frill",
      mark("accessories","Select an unlocked garment template first for edge placement. Open Accessories.",true),
      mark("ruffles","Choose Ruffles, then choose a family and style.",true,"Return to Browse and clear the search."),
      mark("ruffle-settings","Choose Follow edge and a garment edge, or Freehand for photos. Adjust the section, offset, folds and fabric."),
      mark("trim-place","Apply along edge creates a separate stroke. Use Select and Edit stroke to change it. Save your project.")),
    guide("trim",details,"Place an accessory","Shoes, jewellery, decorations, buttons, zips and stitches",
      mark("accessories","Tap Accessories in the bottom toolbar or the left sidebar.",true),
      mark("trim-types","Choose a type and adjust the style, colour and size."),
      step('[aria-label="Trim preview"]',"Check the preview. When a garment panel is available, choose where to place the detail."),
      mark("trim-place","Choose the available canvas, garment or 3D placement when ready.")),
    ...studio,
    ...(role==="guest"?[guide("access",projects,"Keep your work","Sign in for saving and downloads",
      step('[title="Save this design to My Projects"]',"Sign in to save, download or share. The guide never submits your work."))]:[
      guide("library",projects,"Save design variations","Browser copies and reusable components",file,
        mark("library","Open Design library.",true),
        step('[aria-label="Design library"]',"Choose Components for a selected inspiration piece or Variations for a saved project with artwork. These copies stay in this browser."),
        step('[aria-label="Library name"]',"Name the copy before saving. Restore replaces the current canvas and can be undone.",false,"Save to My Projects first for variations or select an inspiration piece for components.")),
      guide("save",projects,"Save and reopen","Cloud projects and local backups",
        step('[title="Save this design to My Projects"]',"Save to My Projects and wait for cloud confirmation."),
        file,mark("download","Download the project file for a local editable backup."),
        step('[data-guide="projects"],[data-guide="my-projects"]',"My projects opens your folders. Choose Fashion Editor projects to reopen a saved design.")),
      guide("export",projects,"Export or publish","PNG download and Showcase sharing",file,
        mark("export","Export PNG creates a flat image. Use Download project file to keep editable layers."),
        mark("publish","Share to Showcase opens a review form. Check your title, category and visibility before publishing.")),
      ...(role==="creator"?[
        guide("bookDesign","Creator tools","Book from a design","Compare original and edited references",
          mark("canvas","Save the design. For a gallery copy, keep the original and your edits for comparison."),
          step('[title="Save the current private design and book an approved designer"],[data-guide="book-design"]',
            "Choose Book a Designer or Compare & book. Check the designer and references before checkout.",false,"On mobile open the File menu. Add a design before booking.")),
        ...[["pack","Technical pack","Check views, fabric swatches and measurements before sharing."],
            ["campaign","AI Campaign Studio","Upload a model photo you have permission to use or choose a saved one. Review the cost before generating."]].map(([id,label,hint])=>
          guide(id,"Creator tools",label,hint,
            step('[data-guide="ai-menu"],[title="File menu"]',"Open AI tools, or File on mobile. Save your design first.",true),
            mark("workspace","Choose Design workspace.",true,"Open the AI tools menu or mobile File menu first."),
            step('[aria-label="Design stages"]',"Choose "+label+". "+hint,false,"Add artwork before opening Design workspace."))),
        guide("preview","Creator tools","Preview with AI","Find AI Preview and Sketch to Image",file,
        mark("ai","AI Preview opens the preview screen. Review the cost before generating. The guide never spends credits."),
        step('[data-guide="workspace"],[data-guide="ai-menu"]',"Find Design workspace and Sketch to Image in AI tools or the mobile File menu. Save your project first."))]:[])
    ])
  ];
}

export default function EditorGuide({role,prefs,tools,selected,empty,mode,onClose,initialGuide}) {
  return <Walkthrough initialGuide={initialGuide} role={role} scope={mode==="3d"?"3d":"editor"} title="Learn Fashion Editor" topics={editorTopics(role,mode,tools,selected,empty)}
    prefs={prefs} onClose={onClose}/>;
}
