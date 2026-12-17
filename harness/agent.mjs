/* ---------- agent.mjs — the agent loop ----------
   The agent loop: one model call per step, a fixed tool set, a hard cap.

   The shape it keeps:
   - one model call per step, and the model answers with one JSON step
   - a fixed tool set: calc, notebook.read, notebook.save, done
   - a hard step cap (6 by default)
   - a stop switch checked before each step
   - every step handed to the caller as it happens, so it can be drawn as a trace
   - a reply that is not a valid step turns into a plain plan, never a loop
   - notebook.save only prepares a card; nothing is written without a separate commit

   No DOM, no storage layer:    The caller injects the model call, the notebook store and the consent gate. */

import { agentSysPrompt, plainPlanNudge } from "./prompts.mjs";
import { calcRun, notebookRead, prepareCard, commitCard } from "./tools.mjs";

export const AGENT_LIMIT = 6;
export const TOOL_NAMES = ["done", "calc", "notebook.read", "notebook.save"];

/* محلّل متسامح: بيقبل JSON متلفلف في ``` أو حواليه كلام */
export function tolerantJson(raw){
  var s=String(raw||"").trim();
  s=s.replace(/^```[a-zA-Z]*\s*/,"").replace(/```\s*$/,"").trim();
  var i=s.indexOf("{"), j=s.lastIndexOf("}");
  if(i<0||j<=i) return null;
  var body=s.slice(i,j+1);
  try{ return JSON.parse(body); }catch(e){}
  try{ return JSON.parse(body.replace(/,\s*([}\]])/g,"$1")); }catch(e){}
  return null;
}

export function agentParse(raw){
  var j=tolerantJson(raw);
  if(!j||typeof j!=="object") return null;
  var tool=String(j.tool||"").trim().toLowerCase();
  if(tool!=="done"&&tool!=="calc"&&tool!=="notebook.read"&&tool!=="notebook.save") return null;
  return {tool:tool,input:String(j.input||"").trim(),say:String(j.say||"").trim(),
    answer:String(j.answer||"").trim(),
    points:Object.prototype.toString.call(j.points)==="[object Array]"?j.points.map(function(v){return String(v==null?"":v).trim();}).filter(Boolean):[]};
}

/* محفّزات الوكيل — قواعد محلية، من غير أي طلب زيادة */
export function agentTriggers(t){
  var s=String(t||"");
  if(/(وكيل|agent)/i.test(s)) return true;
  if(/(نفّذ|نفذي|نفّذيها|نفذها|execute|run it)/i.test(s)) return true;
  if(/(اقرا|اقرأي|اقرأ|شوف|شوفي|افتح|افتحي)\s*(في\s*)?(الدفتر|دفتر)/i.test(s)) return true;
  if(/(دوّر|دور|ابحث|دوري|ابحثي)\s*(في\s*)?(الدفتر|دفتر)/i.test(s)) return true;
  if(/(دوّر|دور|ابحث|دوري|ابحثي)\s+على/i.test(s)) return true;
  if(/(احسب|احسبي|احسبها|حساب|كام يوم|باقي كام)/i.test(s)) return true;
  return false;
}

/**
 * runAgent(task, opts)
 *
 * opts.call                 async ({messages, temperature, max_completion_tokens}) => string   (required)
 * opts.store                array of notebook cards, read-only for this run (default [])
 * opts.name                 assistant name used in the prompt (optional)
 * opts.lang                 "ar" | "en" (default "ar")
 * opts.limit                step cap (default AGENT_LIMIT)
 * opts.onStep               (step) => void, called as each step lands
 * opts.isStopped            () => bool, checked before each step
 * opts.askNotebook          async (query) => {granted:bool, line:string}
 *                           consent gate for notebook.read. If absent, the read is refused.
 * opts.onCard               (card) => void, called when a card is prepared (not saved)
 * opts.commitCard           bool — write the prepared card into opts.storeFile? No:
 *                           the harness never writes. Use commitCard() yourself.
 *
 * Returns {answer, via, steps, calls, card, stopped, hitLimit}
 */
export async function runAgent(task,opts){
  var o=opts||{};
  if(typeof o.call!=="function") throw new Error("runAgent needs opts.call");
  var limit=o.limit||AGENT_LIMIT;
  var store=Array.isArray(o.store)?o.store:[];
  var onStep=o.onStep||function(){};
  var isStopped=o.isStopped||function(){ return false; };
  var askNotebook=o.askNotebook||null;
  var onCard=o.onCard||function(){};

  var msgs=[
    {role:"system",content:agentSysPrompt({name:o.name,lang:o.lang})},
    {role:"user",content:String(task||"").slice(0,2000)}
  ];
  var steps=[], calls=0, answer="", via="", card=null, noteGranted=false;
  var stopped=false, hitLimit=false;

  for(var i=0;i<limit;i++){
    if(isStopped()){ stopped=true; break; }
    var raw="";
    try{ raw=await o.call({messages:msgs,stream:false,temperature:0.3,max_completion_tokens:600}); }catch(e){ raw=""; }
    calls++;

    var step=agentParse(raw);
    if(!step){
      /* مش نداء أداة صالح → خطة نصية، مرة واحدة، وبعدها نقف */
      msgs.push({role:"user",content:plainPlanNudge()});
      var ptxt="";
      try{ ptxt=await o.call({messages:msgs,stream:false,temperature:0.5,max_completion_tokens:500}); }catch(e){ ptxt=""; }
      calls++;
      answer=String(ptxt||"").trim()||"مقدرتش أحوّلها لخطوات. قولي المهمة تاني وأنا أرتّبها كلام عادي.";
      via="plain plan · no tools";
      break;
    }

    if(step.tool==="done"){
      answer=step.answer||"خلصت.";
      via="agent · "+calls+" calls";
      break;
    }

    var res={ok:true,out:""};
    if(step.tool==="calc"){
      res=calcRun(step.input);
    }else if(step.tool==="notebook.read"){
      if(!noteGranted){
        if(!askNotebook){
          res={ok:false,out:"مفيش بوابة موافقة متوصّلة، فالدفتر ما اتفتحش."};
        }else{
          var d=null;
          try{ d=await askNotebook(step.input); }catch(e){ d=null; }
          if(d&&d.granted){ noteGranted=true; res=notebookRead(store,step.input); }
          else res={ok:false,out:"الدفتر ما اتفتحش: "+((d&&d.line)||"مفيش موافقة.")};
        }
      }else{
        res=notebookRead(store,step.input);
      }
    }else if(step.tool==="notebook.save"){
      card=prepareCard(step);
      onCard(card);
      res={ok:true,out:"جهّزت الكارت. مفيش حاجة بتتكتب غير لما يدوس حفظ."};
    }

    var row={tool:step.tool,input:step.input,out:(res.ok?"":"✕ ")+String(res.out||""),at:Date.now()};
    steps.push(row);
    onStep(row);

    msgs.push({role:"assistant",content:JSON.stringify({tool:step.tool,input:step.input,say:step.say})});
    msgs.push({role:"user",content:"نتيجة "+step.tool+":\n"+String(res.out||"").slice(0,1200)+"\nكمّلي: نداء أداة تاني أو done."});

    if(steps.length>=limit){ hitLimit=true; break; }
  }

  if(!answer){
    if(stopped) answer="وقفت زي ما قلت. اللي فوق ده اللي اتنفّذ.";
    else if(hitLimit||steps.length>=limit) answer="وصلت لحد "+limit+" خطوات. اللي فوق ده اللي اتنفّذ؛ قولي كمّلي وأنا أكمّل.";
    else answer="خلصت من غير رد نهائي.";
    via="agent · step limit";
  }

  return {answer:answer,via:via,steps:steps,calls:calls,card:card,stopped:stopped,hitLimit:hitLimit};
}

export { commitCard, calcRun, notebookRead, prepareCard };
