import {toolTasks} from "./helpTasks";
const step=(target,text,hint="This control is unavailable here. Check the page status or try the next step.")=>({target,text,hint});
const named=(label,text,hint)=>step('[aria-label="'+label+'"]',text,hint);
const byId=(id,text,hint)=>step('[data-help="'+id+'"]',text,hint);

export function workspaceTopics(role,pathname){
  if(!["creator","designer"].includes(role))return [];
  const creator=role==="creator";
  const base="/"+role+"/";
  const topics=[];
  function add(page,title,description,...steps){
    const path=base+page;
    topics.push({id:page,path,title,description,group:pathname===path?"On this page":"Explore the workspace",steps});
  }
  const folder=(key,text)=>step('main a[href="'+base+'projects/'+key+'"]',text);
  if(creator){
    add("wallet/credits","Buy AI credits","One-time packs and payment history",
      step('main fieldset:has(input[name="credits"])',"Select a credit pack. Check its price and the number of credits before continuing.","Wait for the credit packs to load."),
      step("main h2","Review Purchase history. If a payment is pending, use Check payment before paying again.","Refresh once your payment details are available."));
    add("showcase","My Runway","Manage garments and try on a look",
      byId("photo","Add your fitting photo or change the current one. Return to the runway after choosing a photo.","Return from photo management to view the runway."),
      step(".rw-closet .rw-link","Manage lets you change the rack. Choose Done when you finish."),
      step(".rw-closet label:has([aria-label='Upload garments'])","Upload garment images or choose an existing look. Select the garment you want to try.","Close Manage and wait for the rack to load."),
      step(".rw-try","Check the displayed credit cost and daily allowance before you try on a look. Reopen a saved fitting without generating again.","Select a garment and leave Manage mode to see fitting options."));
    add("tools","Choose an AI tool","Sketch, text, virtual fittings and saved images",
      named("Search creative tools","Search by task. Clear your search and select All to see every tool."),
      named("Open AI Sketch to Image","Start with a sketch to keep its silhouette and details. Check the credit cost before generating.","Clear search and filters to see Sketch to Image."),
      named("Open AI Text to Image","Describe the garment, cut, fabric and colour. Use Save to My Images on a result you want to keep.","Clear search and filters to see Text to Image."),
      named("Open AI Virtual Try-On","Choose a person photo and a clear garment image. Review both before generating.","Clear search and filters to see Virtual Try-On."));
    add("tools/sketch-to-image","Convert a fashion sketch","Upload references, select fabric and preserve details",
      step('label[for="sketch-upload"]',"Add up to five sketches. Check the thumbnails and remove any unwanted references."),
      step("#sketch-fabric","Use the fabric selector to keep the drawn material or specify another fabric."),
      step("#sketch-instruction","Describe important seams, colours and details to preserve. Check the cost before generating."),
      named("Sketch conversion result","Inspect the result before saving. Save to My Images keeps a separate copy in Projects.","The result appears after generation. You can finish the guide without generating."));
    add("tools/text-to-image","Design from text","Write a prompt, choose a format and save",
      step("#t2i-prompt","Describe the cut, colour, fabric and camera angle. Mention details you want to preserve."),
      step("#t2i-ratio","Choose the image proportions, then review the mode and credit cost before generating."),
      named("AI image result","Review the output and choose Save to My Images if you want to keep it.","Generate only when ready. No generation is required to finish this guide."));
    add("tools/virtual-try-on","Try on a garment","Pick the right person photo and clothing reference",
      step('label[for="tryon-person"]',"Choose a well-lit front view. Keep the relevant body area visible and arms away from the outfit."),
      step('label[for="tryon-garment"]',"Use one garment, facing forward with the edges visible."),
      step("#tryon-category","Choose the matching clothing category. Check the displayed allowance and cost before generating."),
      named("Virtual Try-On result","Compare the result with the original. Save the looks you want to keep.","Results appear after a fitting. You can finish without generating."));
    add("bookings/new","Prepare a booking","Designer, project brief and appointment choice",
      step('main input[placeholder="Search designers"]',"Choose a designer for the project.","A designer may already be selected for this design."),
      step('main input[placeholder="500.00"]',"Enter the agreed project price. Check the amount and any appointment fee in checkout.","Select the designer first to see pricing."),
      step("main fieldset legend","Project Only skips the appointment fee. For a Designer Appointment, select an available date and time.","Choose a designer to see booking options."),
      step('main textarea[placeholder^="Describe the concept"]',"Describe the work, deliverables and deadline. Review checkout yourself. Pay Later keeps an unpaid draft.","Open the project brief before continuing."));
    add("directory","Find a designer","Compare designers before booking",
      named("Search designers","Search for a designer by name. Open a profile to review their work."),
      named("Maximum starting rate in USD","Set a budget for starting rates. Review the final price separately at checkout."));
    add("rewards","Invite a creator","Referral link and reward points",
      step("#refer-heading","Invite a new creator. Both email verification and ID approval are required for rewards."),
      step("#referral-link","Copy your link to share it. You earn 10 points and the new creator earns 5. These are separate from AI credits.","Wait for your link to load or use Retry."),
      step('[aria-labelledby="refer-heading"]',"Check invitation statuses below your link. Pending invitations have not earned points yet."));
  }else{
    add("explore","Explore Showcase","Browse published fashion looks",
      named("Featured fashion looks","Browse the featured designs. Use the gallery for category and search filters.","Featured designs may still be loading."),
      step('main a[href="/designer/designs"]',"Open Design Gallery to browse by category."));
    add("inventory","Manage inventory","Search and filter your designs",
      byId("inventory-search","Find a design by title, SKU, style or tag."),
      named("Filter inventory by category","Narrow your inventory to a clothing category."),
      named("Filter inventory by source","Filter by how the design was created."),
      named("Filter inventory by status","Check publication status before making changes."));
  }
  add("designs","Browse Design Gallery","Search and filter designs",
    named("Search designs","Enter a style or garment name."),
    named("Filter designs","Choose a filter, then search. Clear filters if there are no matches."));
  add("projects","Find saved work","My Projects and design folders",
    folder("editor","Open an editable cloud project in Fashion Editor. Use the question mark there for drawing and 3D guides."),
    folder("uploads","Find designs you uploaded, including private work."),
    ...(creator?[folder("images","My Images contains results you chose to save. Your generation history stays separate."),
      folder("technical-packs","Open a technical pack to edit production details, print a PDF or prepare a booking attachment.")]:
      [folder("published","Review designs currently published to Showcase.")]));
  add("upload","Upload a design","Images, descriptions and visibility",
    byId("upload-image",creator?"Choose up to six images. The first is the default cover. Use the cover control on another image to feature it.":"Choose up to six images. Place each sketch beside its finished look, label the views and select a cover."),
    step(creator?'[data-help="upload-title"]':"#design-title","Add a descriptive title, explain the garment and pick the most relevant category."),
    step(creator?'[data-help="visibility"]':"#designer-upload-visibility","Review who can see the design. Choose private for work in progress. Only submit when you are ready."));
  add("bookings","Bookings and progress",creator?"Find a booking and follow production":"Find requests and update progress",
    byId("booking-search",creator?"Search by designer, booking title or ID.":"Search by creator or booking ID."),
    byId("active-bookings","Choose the appropriate status tab. Open a booking to see its details."),
    step('main a[href^="'+base+'bookings/"]:not([href$="/new"])',"Open the booking, then reopen Help for a tracking walkthrough on eligible projects.","No matching bookings yet. Try a different tab or clear the search."));
  if(pathname.startsWith(base+"bookings/") && pathname!==base+"bookings/new"){
    add(pathname.slice(base.length),"Project tracking","Design updates and manufacturing",
      step('[aria-label="Booking tracking"] h2',"Review project updates in chronological order.","Tracking is available on eligible accepted Project Only bookings. Appointments and unpaid drafts do not have this timeline."),
      step('[aria-label="Booking tracking"] form',creator?"Review the latest update before replying or choosing manufacturing.":"Record the current stage and add an update for the creator.","Actions depend on the current stage and who needs to respond."),
      named("Manufacturing progress","Follow manufacturing through completion. Courier delivery is handled separately.","This appears once manufacturing is underway."));
    topics.at(-1).id="tracking";
  }
  add("wallet",creator?"Wallet and subscription":"Earnings and payouts",creator?"Plans, credits and transaction history":"Balances and payout methods",
    step("main h1",creator?"Review your wallet and credit information. Reward points are listed separately under Rewards.":"Check your available balance before requesting a payout."),
    ...(creator?[step("#subscription","Compare plan benefits and included credits before subscribing."),
      byId("transactions","Check transaction history for recent activity.")]:
      [named("Payout method","Review the available payout options and account details. Submit only after checking the amount and destination.","Payout options depend on your account status.")]));
  add("projects/uploads","Change a Showcase cover","Uploaded designs and gallery images",
    step("main h1","Find your uploaded design. Look for the row of images under it."),
    step('button[aria-label*="Showcase cover"]',"Choose a thumbnail to change the cover. Wait for the selection indicator.","Open a design with multiple images."));
  if(creator){
    add("settings","Save body measurements","Measurements for bookings and technical packs",
      step("#measurements","Choose your unit and enter the measurements you know. Use the tape illustration to check placement."),
      step("#measurements","Choose Save measurements. Review what you include in a booking or pack."));
    add("projects/images","Find My Images","Saved results and generation history",
      named("Search My Images","Search for the name you saved. For unsaved results check the original tool’s history."),
      named("Filter by tool","Filter by the tool that created your image."));
    add("projects/technical-packs","Use a technical pack","Fabric pages, editable copies, history and revisions",
      step("main h1","Choose a saved pack to review its measurements and materials. History lets you restore an older revision as a copy."),
      step('[data-help="pack-editor"]',"Choose Open in Fashion Editor to copy individual views.","Open a saved pack with images first."),
      named("Views to copy","Select the views to copy as separate layers. The original pack stays unchanged."));
    for(const [id,,answer,,,title] of toolTasks){
      add("tools",title,answer.split(". ").slice(1).join(". "),
        named("Search creative tools","Clear filters, then search for "+title+"."),
        named("Open "+title,answer,"Clear search and choose All to see the tool."));
      topics.at(-1).id=id;
    }
  }else add("projects/published","Reopen published work","Published designs in Fashion Editor",
    step("main h1","Find the design in your published work. Choose Open in Fashion Editor when available."));
  add(creator?"settings":"profile-settings","Edit your profile name","Rename your account and save profile changes",
    step(creator?'main input[name="full_name"]':"#designer-public-name","Edit your name in profile settings. Choose Save Profile and check your profile afterward.","Open the profile editing section to change your name."));
  topics.at(-1).id="profileName";
  return topics.sort((a,b)=>Number(b.path===pathname)-Number(a.path===pathname));
}
