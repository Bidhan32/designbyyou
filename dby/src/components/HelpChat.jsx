import {useEffect,useRef,useState} from "react";
import {ArrowUp,ChevronRight,Trash2} from "lucide-react";
import API from "../api/axios";
import {detectLanguage,localReply} from "./helpAnswers";
import {editorLinks} from "./helpTasks";

const text={
  en:{
    intro:"What would you like to do?",show:"Show me how",more:"Ask AI for more detail",
    blocked:"Please remove links, contact details, passwords, codes and payment details before asking.",
    restricted:"That feature is not available in this workspace. I can help with the tools you see here.",
    offline:"AI is unavailable right now. Try the guides or ask about a specific tool.",
    limit:"The assistant has reached its request limit. Try again later or use the guides.",
    guest:"Choose a tool in Guides for step-by-step help. Sign in for open-ended AI questions.",
    notice:"Open questions go to fal AI with your role and guide topic. Leave out private details.",
    local:"Guide",hint:"Ask about this page…"
  },
  ne:{
    intro:"के गर्न चाहनुहुन्छ?",show:"गरेर देखाउनुहोस्",more:"AI बाट थप जानकारी",
    blocked:"लिंक, सम्पर्क विवरण, पासवर्ड, कोड र भुक्तानी विवरण हटाउनुहोस्।",
    restricted:"यो सुविधा यहाँ उपलब्ध छैन। म यहाँका उपकरणबारे सहयोग गर्न सक्छु।",
    offline:"अहिले AI उपलब्ध छैन। गाइड हेर्नुहोस् वा कुनै उपकरणबारे सोध्नुहोस्।",
    limit:"अहिले प्रश्नको सीमा पुगेको छ। केही समयपछि प्रयास गर्नुहोस् वा गाइड हेर्नुहोस्।",
    guest:"गाइडबाट उपकरण छान्नुहोस्। थप AI सहयोगका लागि साइन इन गर्नुहोस्।",
    notice:"खुला प्रश्न, भूमिका र गाइडको विषय fal AI मा जान्छन्। निजी विवरण नलेख्नुहोस्।",
    local:"गाइड",hint:"यो पृष्ठबारे सोध्नुहोस्…"
  },
  mixed:{
    intro:"Ke garna chahanu hunchha?",show:"Kasari garne dekhaunus",more:"AI sanga thap sodhnus",
    blocked:"Link, contact details, password, code ra payment details hataunus.",
    restricted:"Yo feature yaha available chhaina. Yaha bhayeka tools bare sodhnus.",
    offline:"Ahile AI available chhaina. Guides hernus wa tool ko naam lekhnus.",
    limit:"Question limit pugyo. Pachhi try garnus wa Guides hernus.",
    guest:"Guides bata tool chhannus. AI ko lagi sign in garnus.",
    notice:"Open questions, role ra guide topic fal AI ma jancha. Private details nalekhnus.",
    local:"Guide",hint:"Yo page bare sodhnus…"
  }
};
// Keep in sync across both deploys. Never forward private-looking questions.
function privateContent(text){
  const normalized=text.normalize("NFKC").replace(/[\u200b-\u200f\u2060\ufeff]/g,"");
  if(!/\p{L}/u.test(normalized))return true;
  if(/\u092a\u093e\u0938\u0935\u0930\u094d\u0921|\u0913\u091f\u093f\u092a\u0940|\u0916\u093e\u0924\u093e \u0928\u092e\u094d\u092c\u0930|\u0915\u093e\u0930\u094d\u0921 \u0928\u092e\u094d\u092c\u0930/u.test(normalized))return true;
  return /[\u202a-\u202e\u2066-\u2069]|\p{Cc}/u.test(normalized.replace(/[\r\n\t]/g,"")) ||
    /\b(?:password|passcode|secret|otp|api[_ -]?key|token|cvv|pin|iban|swift code|card number|account number|routing number|private key|passport|national id)\b|(?:https?|ftp|mailto|tel|data|javascript):|www\.|@|\b[a-z0-9-]+\.[a-z]{2,24}\b/iu.test(normalized) ||
    /(?:\p{Nd}[\s.,()+\u2010-\u2015/-]*){6}|[a-f0-9]{8}-[a-f0-9]{4}-|[a-z0-9_-]{32,}|\b(?:bearer\s+\S+|(?:sk|pk)[_-](?:test_|live_|[a-z0-9_-]{15,})|eyJ[\w-]+\.[\w-]+\.)/iu.test(normalized);
}

function unavailable(text,role){
  const value=text.normalize("NFKC").replace(/[\u200b-\u200f\u2060\ufeff]/g,"").replace(/[-_]+/g," ");
  if(role==="designer" && /(?:designer|\u0921\u093f\u091c\u093e\u0907\u0928\u0930)\s*(?:book|\u092c\u0941\u0915)(?:\s|$)/i.test(value))return true;
  if(role==="designer")return /\b(?:ai\s*(?:tools?|preview|credits?)|book(?:ing)?\s+(?:a\s+|another\s+)?designer|new booking(?! request)|top\s?up|(?:buy|purchase|add) credits?|credit pack|virtual try\s?on|sketch to image|text to image|generate (?:an? )?image|my runway|my images|referral link|creator wallet)\b/i.test(value);
  return /\b(?:designer payouts?|request (?:a )?payout|manage inventory|update manufacturing status)\b/i.test(value);
}

function unsafeReply(answer,role){
  answer=answer.normalize("NFKC").replace(/[\u200b-\u200f\u2060\ufeff]/g,"");
  return privateContent(answer) || unavailable(answer,role) ||
    /(?:payment|booking|refund|payout|\u092d\u0941\u0915\u094d\u0924\u093e\u0928\u0940)\s+(?:successful|complete|confirm|paid|safal|\u0938\u092b\u0932)\s*(?:bhayo|bhayeko|\u092d\u092f\u094b|\u092d\u090f\u0915\u094b)/iu.test(answer) ||
    /\b(?:payment|booking|transfer|refund|payout) (?:successful|completed|confirmed|received|failed|approved|declined)\b|\b(?:share|send|provide|enter) (?:me |us )?(?:your )?(?:bank|card|login|payment details|email|phone)\b/i.test(answer) ||
    /\b(?:i|we)(?:'ve| have| already| just| successfully)* (?:booked|paid|charged|refunded|sent|saved|approved|verified|updated|cancelled|canceled|generated|checked|changed|processed)\b|\byou (?:have|owe) \d|\byour (?:payment|booking|balance|account|refund|payout|transfer|credits?|subscription|id) (?:is|was|has|are|were|shows|contains|failed|succeeded)\b|(?:[$\u20ac\u00a3]|\b(?:usd|aed)\b)\s*\d|\b\d+\s*(?:usd|aed|credits?|points?)\b|\b(?:wire|send|transfer) (?:money|funds|cash)|<\/?[a-z]|\[[^\]]+\]\(/i.test(answer);
}

const complex=/\b(why|error|fails?|failed|unable|broken|cannot|can't|doesn't|not working|difference|compare|kina|milena|bhayena|chaina|xaina|tips|advice|more detail)\b|किन|मिलेन|भएन|समस्या/i;

export default function HelpChat({role,scope,topics,current,onGuide,prefs}){
  const [turns,setTurns]=useState([]);
  const [input,write]=useState("");
  const preference=prefs.language;
  const [busy,wait]=useState("");
  const request=useRef(null);
  const retryAt=useRef(0);
  const log=useRef(null);
  const last=turns.at(-1);
  const lang=detectLanguage(input || busy,preference,last?.language);
  const ui=text[lang];
  // Resolve navigation from local allowlists only. Provider text is never used as a URL.
  if(scope==="workspace"){
    const links=[...editorLinks,"stylus","clip","shade","compare",...(role==="creator"?["campaign","preview"]:[])];
    topics=[...topics,...links.map(id=>({id,editorGuide:id,path:"/"+role+"/fashion-editor",title:"Fashion Editor"}))];
  }
  const signedIn=role==="creator" || role==="designer";
  const recent=turns.slice().reverse().find(t=>t.guide && topics.some(g=>g.id===t.guide));
  const context=recent?.guide || current;
  const samples=scope==="3d"?["panel","hardware","reshape"]:scope==="editor"?["fabrics","mask","builder"]:
    role==="designer"?["inventory","projects","bookings"]:["projects","tools/sketch-to-image","rewards"];
  const suggestions=[...new Set([current,...samples].filter(Boolean))].map(id=>topics.find(t=>t.id===id)).filter(Boolean).slice(0,3);
  const query=input.trim();
  const suggested=query.length>=3&&!privateContent(query)&&!unavailable(query,role)&&!complex.test(query)
    ? localReply(query,topics,lang,context,scope):null;
  const shortcut=topics.find(t=>t.id===suggested?.guide);
  useEffect(()=>()=>request.current?.abort(),[]);
  useEffect(()=>{
    if(log.current)log.current.scrollTop=log.current.scrollHeight;
  },[turns,busy]);
  function clear(){
    request.current?.abort();
    request.current=null;
    wait("");
    setTurns([]);
    write("");
  }
  async function ask(raw,force=false,sourceLang,guideId){
    const question=raw.trim();
    if(!question || request.current || question.length>500)return;
    const language=sourceLang || detectLanguage(question,preference,last?.language);
    const copy=text[language];
    const privateText=privateContent(question);
    const append=(answer,guide=null,source="local")=>{
      setTurns(prev=>[...prev.slice(-9),{question:privateText?"…":question,language,answer,guide,source}]);
    };
    write("");
    if(privateText)return append(copy.blocked);
    // Reuse only the immediately preceding answer in this mounted conversation.
    if(!force && last?.source==="ai" && last.language===language && last.question===question){
      if(log.current)log.current.scrollTop=log.current.scrollHeight;
      return;
    }
    if(unavailable(question,role))return append(copy.restricted);
    const local=localReply(question,topics,language,context,scope);
    const localTopic=topics.find(t=>t.id===local?.guide);
    const lastTopic=topics.find(t=>t.id===context);
    const follow=/^(next|what next|then|ani|ani pachi|how|अब|त्यसपछि|अनि)[ ?!.]*$/i.test(question);
    if(follow && recent && !force){
      const guide=topics.find(t=>t.id===recent.guide);
      if(language==="en" && guide?.steps?.length){
        const step=Math.min((recent.step ?? -1)+1,guide.steps.length-1);
        setTurns(prev=>[...prev.slice(-9),{question,language,answer:guide.steps[step].text,guide:guide.id,source:"local",step}]);
        return;
      }
    }
    // Use reviewed copy for costs and checkout. Never guess a live payment state.
    if(local && (["wallet","wallet/credits","bookings/new","rewards"].includes(local.guide) ||
       /\b(?:payment|refund|balance|paid|fee|pricing|price|cost)\b/i.test(question))){
      return append(local.answer,local.guide,"guide");
    }
    const command=/^(?:compare changes|compare (?:&|and) book|pen only|stylus only)[?.!]*$/i.test(question);
    if(!force && local && (!signedIn || command || (!complex.test(question) && question.length<=90 && !(follow && recent))))return append(local.answer,local.guide);
    if(!signedIn)return append(copy.guest);
    if(retryAt.current>Date.now())return append(local?copy.limit+"\n"+local.answer:copy.limit,local?.guide,"fallback");
    const focus=topics.find(t=>t.id===guideId) || localTopic || lastTopic;
    const controller=new AbortController();
    request.current=controller;
    wait(question);
    try{
      const {data}=await API.post("/users/assistant",{
        question,scope,language,page:current || null,previous:focus?.id || null,
        ...(force&&focus?{detail:true}:{})
      },{signal:controller.signal,timeout:24000});
      if(controller.signal.aborted)return;
      if(typeof data?.answer!=="string" || !data.answer.trim() || data.answer.length>1200 || unsafeReply(data.answer,role))throw Error("Invalid answer");
      append(data.answer,topics.find(t=>t.id===data.guide)?.id || null,"ai");
    }catch(error){
      if(controller.signal.aborted)return;
      const status=error.response?.status;
      if(status===429){
        const seconds=Number(error.response?.headers?.["retry-after"]);
        retryAt.current=Date.now()+1000*Math.min(86400,Math.max(1,seconds || 10));
      }
      const hint=status===429?copy.limit:status===400?copy.blocked:copy.offline;
      append(local?hint+"\n"+local.answer:hint,local?.guide,"fallback");
    }finally{
      if(request.current===controller){request.current=null;wait("");}
    }
  }
  return <div className="dby-chat [overflow-wrap:anywhere]">
    <div className="flex items-center justify-between gap-1">
      <select aria-label="Answer language" value={preference} onChange={e=>prefs.update({language:e.target.value})}
        className="min-h-11 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 text-sm">
        <option value="auto">Auto language</option><option value="en">English</option>
        <option value="ne">नेपाली</option><option value="mixed">Nepali + English</option>
      </select>
      <button type="button" onClick={clear} aria-label="Clear conversation" title="Clear conversation"><Trash2 size={17}/></button>
    </div>
    <div ref={log} role="log" aria-live="polite" className="max-h-[min(42dvh,360px)] overflow-y-auto overscroll-contain py-2">
      {!turns.length && !busy && <>
        <p className="font-semibold">{ui.intro}</p>
        {suggestions.map(t=><button type="button" key={t.id} className="w-full text-left text-sm hover:bg-subtle"
          onClick={()=>{const result=localReply("next",topics,lang,t.id,scope);
            setTurns([{question:t.title,language:lang,...result,source:"local"}]);}}>
          <span className="flex-1">{t.title}</span><ChevronRight size={16}/></button>)}
      </>}
      {turns.map((turn,i)=>{
        const topic=topics.find(t=>t.id===turn.guide);
        const labels=text[turn.language];
        return <div key={i} className="mb-3">
          <div className="[overflow-wrap:anywhere] ml-auto mb-2 w-fit max-w-[92%] rounded-xl bg-subtle px-3 py-2">{turn.question}</div>
          <small className="font-semibold text-action">{turn.source==="ai"?"DBY AI":labels.local}</small>
          <p className="whitespace-pre-line [overflow-wrap:anywhere]">{turn.answer}</p>
          {topic && <button type="button" disabled={busy} className="bg-action px-3 text-on-action" onClick={()=>onGuide(topic)}>
            {labels.show}<ChevronRight size={15}/></button>}
          {topic && signedIn && turn.source==="local" && turn===last &&
            <button type="button" className="text-sm underline" disabled={busy}
              onClick={()=>ask(turn.question,true,turn.language,turn.guide)}>{labels.more}</button>}
        </div>;
      })}
      {busy && <p role="status">{busy}<br/>DBY AI …</p>}
    </div>
    {shortcut&&!busy&&<button type="button" className="w-full break-words bg-subtle px-2 text-left text-sm text-action"
      onClick={()=>onGuide(shortcut)}>{ui.show} · {shortcut.title}<ChevronRight size={15}/></button>}
    <form className="flex items-end gap-2" onSubmit={event=>{event.preventDefault();ask(input);}}>
      <textarea className="min-w-0 flex-1 resize-none rounded-lg border border-line bg-subtle p-2 text-base"
        aria-label="Ask DBY" value={input} onChange={e=>write(e.target.value)} rows={2} maxLength={500} placeholder={ui.hint}
        onKeyDown={event=>{
          if(event.key==="Enter" && !event.shiftKey && !event.nativeEvent.isComposing){
            event.preventDefault();ask(input);
          }
        }}/>
      <button type="submit" aria-label="Send question" disabled={busy||!input.trim()} className="bg-action text-on-action"><ArrowUp size={19}/></button>
    </form>
    <small className="mt-2 block text-muted">{signedIn?ui.notice:ui.guest}</small>
  </div>;
}
