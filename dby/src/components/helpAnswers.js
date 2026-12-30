// Manual answers are available even when the model is offline. IDs map to real guides.
import {tasks} from "./helpTasks";
const entries=[
  ["wallet/credits",/top[\s-]?up|(?:buy|purchase|add|more) (?:ai )?credits?|credit packs?/i,
    "Open Wallet and choose Buy AI credits. Select a one-time pack and review the total. For a pending purchase, check Purchase history before paying again.",
    "Wallet \u092e\u093e Buy AI credits \u0916\u094b\u0932\u094d\u0928\u0941\u0938\u094d\u0964 Pack \u091b\u093e\u0928\u0947\u0930 \u092e\u0942\u0932\u094d\u092f \u0939\u0947\u0930\u094d\u0928\u0941\u0938\u094d\u0964 \u092b\u0947\u0930\u093f \u0924\u093f\u0930\u094d\u0928\u0941\u0905\u0918\u093f Purchase history \u091c\u093e\u0901\u091a\u094d\u0928\u0941\u0938\u094d\u0964",
    "Wallet ma Buy AI credits kholnus. Pack ra price hernus. Feri tirnu aghi Purchase history check garnus."],
  ["preview",/ai preview|preview with ai/i,"Open File and choose AI Preview. Review the displayed cost before generating.","File \u092e\u093e AI Preview \u0916\u094b\u0932\u0947\u0930 \u0932\u093e\u0917\u0924 \u0939\u0947\u0930\u094d\u0928\u0941\u0938\u094d\u0964","File ma AI Preview kholera cost hernus."],
  ["custom",/own fabric|custom brush|fabric.*brush|brush.*fabric|आफ्नो कपडा|आफ्नै कपडा|फेब्रिक ब्रस|add brush|aaf.*kapada.*brush/i,
    "Open Brushes, choose Add brush and select your fabric photo. Adjust repeat size, tap Use brush and draw on an unlocked layer.",
    "Brushes मा Add brush थिचेर आफ्नो कपडाको फोटो छान्नुहोस्। Repeat size मिलाएर Use brush थिच्नुहोस् र खुला लेयरमा कोर्नुहोस्।",
    "Brushes ma Add brush thichera fabric photo chhannus. Repeat size milayera Use brush thichnus ani unlocked layer ma kornus."],
  ["mask",/mask|मास्क|बुट्टा|प्याटर्न|pattern|print.*(area|part)|fabric|kapada|कपडा/i,
    "Select one unlocked garment or image and open Pattern Mask. Outline the area or choose Whole garment on a template. Choose fabric, adjust scale and apply.",
    "एउटा अनलक गरिएको डिजाइन छानेर Pattern Mask खोल्नुहोस्। चाहिएको भाग घेर्नुहोस् वा टेम्प्लेटमा Whole garment छान्नुहोस्। कपडा छानेर आकार मिलाउनुहोस् र Apply गर्नुहोस्।",
    "Garment wa image select garera Pattern Mask kholnus. Chahiyeko part outline garnus, wa template ma Whole garment chhannus. Fabric ra size milayera Apply garnus."],
  ["hardware",/zip|जिप|चेन|hardware|snap|3d.*(button|stitch)/i,
    "Open a compatible garment in 3D. Choose 3D hardware, select a detail and tap Place. Tap once for a button or twice on the same surface for a zipper. Adjust Open to move the slider.",
    "मिल्ने गार्मेन्ट 3D मा खोल्नुहोस्। 3D hardware बाट सामान छानी Place थिच्नुहोस्। बटनका लागि एक ठाउँमा र जिपका लागि एउटै सतहमा दुई ठाउँमा थिच्नुहोस्। Open बाट जिप मिलाउनुहोस्।",
    "3D garment ma 3D hardware kholera detail chhannus ani Place thichnus. Button ko lagi ek choti, zip ko lagi eutai surface ma dui point tap garnus. Open slider le zip milauna milchha."],
  ["trim",/button|stitch|chain|बटन|टाँका|trim|accessor/i,
    "In 2D, tap Accessories on the bottom toolbar or left sidebar. Choose the style, adjust size and colour, then place it on the canvas or a supported garment panel.",
    "2D toolbar बाट Accessories खोल्नुहोस्। शैली, आकार र रङ छानेर क्यानभास वा मिल्ने भागमा राख्नुहोस्।",
    "2D ma tala wa baya ko toolbar bata Accessories kholnus. Style, size ra colour milayera canvas wa garment panel ma rakhnus."],
  ["reshape",/reshap|liquify|आकार|silhouette/i,"Open Reshape 3D, set the radius and use short pulls. Choose Done to finish.","Reshape 3D मा ब्रसको आकार मिलाउनुहोस्। बिस्तारै तानेर Done थिच्नुहोस्।","Reshape 3D ma radius milayera bistaarai tannus ani Done thichnus."],
  ["rotate",/zoom|rotate|घुमा|3d/i,"Choose a 3D template, drag to rotate and pinch to zoom.","3D टेम्प्लेट छान्नुहोस्। घुमाउन तान्नुहोस् र जुम गर्न दुई औँला प्रयोग गर्नुहोस्।","3D template ma drag garera ghumaunus, zoom garna pinch garnus."],
  ["layers",/layer|लेयर/i,"Open Layers, add a layer and select its row. Unlock it before drawing.","Layers खोलेर नयाँ लेयर थप्नुहोस्। कोर्नुअघि लेयर छानेर अनलक गर्नुहोस्।","Layers kholera layer add garnus. Draw garnu agadi select ra unlock garnus."],
  ["paint",/brush|lace|mesh|shading|ब्रस/i,"Open Fashion brushes, choose Fabrics or Shading, adjust the preset and tap Use brush.","Fashion brushes मा Fabrics वा Shading छानेर सेटिङ मिलाउनुहोस् र Use brush थिच्नुहोस्।","Brushes ma Fabrics wa Shading chhanera settings milayera Use brush thichnus."],
  ["draw",/draw|pencil|erase|कोर्|मेट|undo|pan tool/i,"Choose Draw or Pencil on an unlocked layer. Use Undo to reverse the last edit.","खुला लेयरमा Draw वा Pencil छान्नुहोस्। पछिल्लो परिवर्तन हटाउन Undo थिच्नुहोस्।","Unlocked layer ma Draw wa Pencil chhannus. Last edit hatauna Undo thichnus."],
  ["access",/save|export|share|download|सेभ|डाउनलोड/i,"Sign in to save, share or download a design.","डिजाइन सेभ, सेयर वा डाउनलोड गर्न साइन इन गर्नुहोस्।","Save, share wa download garna sign in garnus."],
  ["export",/export|share|publish|download|डाउनलोड|सेयर/i,"Open File. Export PNG gives a flat image. Choose Share to Showcase to review publication settings.","File मा Export PNG बाट तस्वीर लिनुहोस्। प्रकाशनका लागि Share to Showcase खोल्नुहोस्।","File bata Export PNG garnus. Publish garna Share to Showcase kholnus."],
  ["save",/sav|project|reopen|सेभ|प्रोजेक्ट/i,"Use Save to My Projects and wait for confirmation. Reopen the design in the editor folder in My Projects.","Save to My Projects थिचेर पुष्टि पर्खनुहोस्। फेरि खोल्न My Projects को सम्पादक फोल्डरमा जानुहोस्।","Save to My Projects thichera confirmation parkhanus. Pachhi My Projects ko editor folder bata kholnus."],
  ["garment",/garment|template|shirt|dress|गार्मेन्ट|लुगा|jacket|start designing/i,"Choose Garment, select a template and press Place on canvas. Tap the canvas once to insert it.","Garment खोलेर टेम्प्लेट छान्नुहोस्। Place on canvas थिचेर क्यानभासमा एक पटक थिच्नुहोस्।","Garment ma template chhannus. Place on canvas thichera canvas ma ek choti tap garnus."],
  ["tracking",/track|manufactur|progress|production|ट्र्याक|प्रगति/i,"Open an accepted Project Only booking. Its timeline shows updates through manufacturing completion. Courier delivery is managed separately.","स्वीकृत Project Only बुकिङ खोल्नुहोस्। उत्पादन सकिँदासम्मको प्रगति त्यहाँ देखिन्छ। कुरियर छुट्टै व्यवस्थापन हुन्छ।","Accepted Project Only booking kholnus. Manufacturing sakkinjel samma progress dekhinchha. Courier chai chhuttai ho."],
  ["bookings/new",/book.*designer|appointment|pay later|booking fee|अपोइन्ट|शुल्क|डिजाइनर.*बुक/i,"Choose a designer and describe the project. Project Only has no appointment fee. A Designer Appointment adds $5 and needs a time slot. Pay Later keeps a draft.","डिजाइनर छानेर विवरण भर्नुहोस्। Project Only मा अपोइन्टमेन्ट शुल्क लाग्दैन। Designer Appointment मा समय छान्नुपर्छ र $5 थपिन्छ। Pay Later ले ड्राफ्ट राख्छ।","Designer chhanera brief bharnus. Project Only ma appointment fee lagdaina. Designer Appointment ma time chhannus, $5 thapinchha. Pay Later le draft rakhchha."],
  ["rewards",/refer|invite|reward|point|रेफर|निम्तो|अङ्क/i,"Copy your link in Rewards. After the new creator verifies email and gets ID approval, you receive 10 points and they receive 5. Points are separate from AI credits.","Rewards बाट लिंक कपी गर्नुहोस्। नयाँ क्रिएटरको इमेल पुष्टि र परिचयपत्र स्वीकृत भएपछि तपाईंलाई १० र उहाँलाई ५ पोइन्ट मिल्छ। यी AI क्रेडिटभन्दा फरक हुन्।","Rewards bata link copy garnus. Naya creator ko email verify ra ID approve bhayepachhi tapailai 10 ra uhalai 5 points aauchha. AI credits chhuttai ho."],
  ["tools/sketch-to-image",/sketch|स्केच/i,"Open Sketch to Image. Upload up to five sketches, choose fabric and describe the details to preserve. Check the credit cost first.","Sketch to Image मा पाँचवटासम्म स्केच राख्नुहोस्। कपडा छानेर जोगाउनुपर्ने विवरण लेख्नुहोस्। क्रेडिट हेर्नुहोस्।","Sketch to Image ma 5 ota samma sketch rakhnus. Fabric chhanera preserve garne details lekhnus. Credits check garnus."],
  ["tools/text-to-image",/text.to.image|prompt|प्रम्प्ट/i,"Open Text to Image. Describe the silhouette, fabric, colours and view. Choose the ratio and review the cost.","Text to Image मा आकार, कपडा, रङ र कुन कोणबाट हेर्ने लेख्नुहोस्। अनुपात र खर्च हेर्नुहोस्।","Text to Image ma design, fabric, colour ra angle lekhnus. Ratio chhanera cost hernus."],
  ["showcase",/runway|hanger|rack|रनवे/i,"In My Runway, add your photo and choose a garment from the rack. Check the displayed cost before trying it on.","My Runway मा आफ्नो फोटो राखेर र्‍याकबाट कपडा छान्नुहोस्। प्रयोग गर्नुअघि खर्च हेर्नुहोस्।","My Runway ma photo rakhera rack bata garment chhannus. Try garnu agadi cost hernus."],
  ["tools/virtual-try-on",/try.?on|fitting|ट्राइ/i,"Choose a clear person photo, a front view of the garment and the matching category. Review the cost before generating.","व्यक्तिको स्पष्ट फोटो, कपडाको अगाडिको फोटो र मिल्ने वर्ग छान्नुहोस्। खर्च जाँच गर्नुहोस्।","Clear person photo ra garment ko front photo rakhnus. Category milayera cost hernus."],
  ["projects",/save|project|my images|technical pack|प्रोजेक्ट|सेभ/i,"Open My Projects. Editable designs and uploaded designs are in separate folders.","My Projects खोल्नुहोस्। सम्पादन गर्न मिल्ने डिजाइन र अपलोड गरिएका डिजाइन छुट्टाछुट्टै फोल्डरमा छन्।","My Projects kholnus. Editable design ra upload gareko design chhuttai folder ma hunchha."],
  ["bookings",/book|बुकिङ/i,"Open Bookings, pick a status and search by name or booking ID.","Bookings मा स्थिति छानेर नाम वा बुकिङ नम्बरले खोज्नुहोस्।","Bookings ma status chhanera naam wa booking ID le khojnus."],
  ["wallet",/wallet|payout|balance|subscription|credit|वालेट|क्रेडिट/i,"Open Wallet to review your available balance and account options. Never send payment details in chat.","Wallet मा मौज्दात र उपलब्ध विकल्प हेर्नुहोस्। च्याटमा भुक्तानी विवरण नपठाउनुहोस्।","Wallet ma balance ra options hernus. Chat ma payment details napathaunus."],
  ["inventory",/inventory|sku|इन्भेन्टरी/i,"Search Inventory by title or SKU. Use the status filter to check publication.","Inventory मा शीर्षक वा SKU ले खोज्नुहोस्। प्रकाशन स्थिति फिल्टरबाट हेर्नुहोस्।","Inventory ma title wa SKU le khojnus. Status filter bata publication hernus."],
  ["upload",/upload|अपलोड|add image/i,"Choose a clear image and check that the correct file is selected.","स्पष्ट फोटो छानेर सही फाइल छ कि जाँच्नुहोस्।","Clear photo chhanera file check garnus."],
  ["designs",/gallery|ग्यालरी/i,"Search Design Gallery by style or garment and narrow the results by category.","Design Gallery मा शैली वा कपडा खोजेर वर्ग छान्नुहोस्।","Design Gallery ma style wa garment khojera category chhannus."],
];
export const languageIndex={en:2,ne:3,mixed:4};
export function detectLanguage(text,preference,previous){
  if(preference!=="auto")return preference;
  if(/[\u0900-\u097f]/.test(text))return "ne";
  if(/\b(kasari|garne|garna|garni|kaha|kata|milcha|milchha|huncha|kasto|cha|xa|ma|maa|ani|k ho|chha|mero|malai|lai|kati|vaneko|pachi|paryo|kasri)\b/i.test(text))return "mixed";
  return text.split(/\s+/).length<3 && previous ? previous:"en";
}
export function localReply(question,topics,language,context,scope){
  question=question.normalize("NFKC").replace(/[-_]+/g," ").trim();
  const available=id=>topics.some(topic=>topic.id===id);
  if(available("fabrics")&&/^(?:show |browse |find )?fabrics?\??$|fabric options|fabric search|search fabric|fabric categor/i.test(question)){
    return {guide:"fabrics",answer:tasks.find(([id])=>id==="fabrics")[languageIndex[language]]};
  }
  if(available("wallet/credits")&&/subscription|membership|change plan|cancel plan|सदस्यता/i.test(question)){
    return {guide:"wallet",answer:{
      en:"Open Wallet → Subscription. Compare the recurring price, benefits and renewal terms. For an existing plan use the available management controls. Buy AI credits is a separate one-time purchase.",
      ne:"Wallet मा Subscription खोल्नुहोस्। शुल्क, सुविधा र नवीकरण हेर्नुहोस्। Buy AI credits बाट एक पटक मात्र क्रेडिट किन्न मिल्छ।",
      mixed:"Wallet → Subscription ma price, benefits ra renewal hernus. Buy AI credits chai ek patak ko top-up ho."
    }[language]};
  }
  const contextual=/^(next|what next|then|ani|ani pachi|अब|त्यसपछि|अनि|show me|how)[ ?!.]*$/i.test(question);
  const task=tasks.find(([id,pattern])=>available(id)&&(contextual?id===context:pattern.test(question)) &&
    !(id==="designs"&&available("inventory")) && !(["trim","designs"].includes(id)&&contextual));
  if(task)return {guide:task[0],answer:task[languageIndex[language]]};
  // Prefer specific tasks over words such as "fabric" and "save".
  const preferred=[
    ["remove",/^delete\b|^remove selected/i],
    ["trim",/accessor|decorations?|गहना/i],
    ["wallet/credits",/top[\s-]?up|(?:buy|purchase|add|more) (?:ai )?credits?|credit packs?|credits?.*(?:kinne|thapne|kharid)/i],
    ["wallet/credits",/credit.*(?:payment|paid|missing|purchase)|(?:payment|paid|missing|purchase).*credits?/i],
    ["tracking",/track|manufactur|project progress/i],
    ["bookings/new",/project only|pay later|booking fee|appointment/i],
    ["bookings",/project only|track.*(?:project|order|booking)|manufactur|booking status|my bookings/i],
    ["wallet",/payment|refund|balance|payout/i],
    ["upload",/upload.*(?:sketch|design|gallery|cover)|(?:reorder|cover image|gallery order)/i],
    ["trim",/(?:flat|2d|canvas).*(?:zip|button|stitch)|(?:zip|button|stitch).*(?:flat|2d|canvas)/i],
    ["custom",/fabric.*brush|brush.*fabric|own fabric|add brush/i],
    ["tools/sketch-to-image",/sketch/i],
    ["tools/text-to-image",/text.to.image/i],
    ["tools/virtual-try-on",/try.?on/i],
    ["hardware",/zip(per)?|3d.*(button|snap|stitch)/i],
    ["mask",/pattern mask|mask/i],
    ["bookings/new",/book.*designer|appointment|booking fee/i],
    ["projects",/my images|my projects|saved project/i],
    ["wallet",/subscription|membership|change plan|cancel plan/i],
    ["upload",/upload (an? )?(image|design|photo)/i]
  ].find(([id,re])=>re.test(question) && topics.some(t=>t.id===id));
  const match=entries.find(([id,pattern])=>topics.some(t=>t.id===id) && pattern.test(question));
  const follow=/^(next|what next|then|ani|ani pachi|अब|त्यसपछि|अनि|show me|how)[ ?!.]*$/i.test(question);
  const id=preferred?.[0] || match?.[0] || (follow?context:null);
  const guide=topics.find(t=>t.id===id);
  if(!guide)return null;
  if(id==="upload" && scope==="editor")return {guide:id,answer:{
    en:"Choose File → Add image. Select the file, then tap the canvas once to place it.",
    ne:"File मा Add image छान्नुहोस्। फोटो छानेपछि क्यानभासमा एक पटक थिच्नुहोस्।",
    mixed:"File bata Add image chhannus. Photo select garera canvas ma tap garnus."
  }[language]};
  if(id==="upload" && scope==="workspace" && language==="en" && topics.some(t=>t.id==="inventory")){
    return {guide:id,answer:"Choose up to six images. Place sketches beside finished designs, label the views and select a cover. Check visibility before submitting."};
  }
  const entry=entries.find(row=>row[0]===id);
  const answer=entry?.[languageIndex[language]] || guide.steps?.[0]?.text;
  return answer?{guide:id,answer}:null;
}
