#!/usr/bin/env node
/* ---------- cli.mjs — شغّل الوكيل من الترمينال ----------
   Run the agent from a terminal against any OpenAI-compatible endpoint.

     export MOHANA_BASE_URL="https://generativelanguage.googleapis.com/v1beta/openai"
     export MOHANA_API_KEY="..."
     export MOHANA_MODEL="gemini-3.5-flash-lite"
     node cli.mjs "احسبلي تاريخ بعد 14 يوم من النهاردة"

   The notebook lives in a JSON file on disk. Reading it asks you first, and a
   card the agent prepares is only written when you answer y: the consent gate
   and the commit gate, both enforced here in the terminal. */

import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { runAgent, commitCard } from "./harness/agent.mjs";
import { createClient } from "./harness/provider.mjs";

function arg(name,def){
  var i=process.argv.indexOf("--"+name);
  return i>-1&&process.argv[i+1]?process.argv[i+1]:def;
}
function flag(name){ return process.argv.indexOf("--"+name)>-1; }

var task=process.argv.slice(2).filter(function(a,i,arr){
  if(a.startsWith("--")) return false;
  var prev=arr[i-1];
  return !(prev&&prev.startsWith("--")&&["name","persona","lang","limit","notebook"].indexOf(prev.slice(2))>-1);
}).join(" ").trim();

if(!task||flag("help")||flag("h")){
  console.log("الاستخدام: node cli.mjs \"المهمة\" [--lang en] [--limit 6] [--notebook path]");
  console.log("محتاج: MOHANA_BASE_URL و MOHANA_MODEL، و MOHANA_API_KEY لو المزود بيطلب مفتاح.");
  process.exit(task?0:1);
}

var baseUrl=process.env.MOHANA_BASE_URL||"";
var apiKey=process.env.MOHANA_API_KEY||"";
var model=process.env.MOHANA_MODEL||"";
if(!baseUrl||!model){
  console.error("ناقص MOHANA_BASE_URL أو MOHANA_MODEL. شوف README للعناوين المجانية.");
  process.exit(2);
}

var nbPath=arg("notebook",path.join(process.cwd(),".mohana","notebook.json"));
function loadStore(){
  try{ return JSON.parse(fs.readFileSync(nbPath,"utf8"))||[]; }catch(e){ return []; }
}
function saveStore(l){
  fs.mkdirSync(path.dirname(nbPath),{recursive:true});
  fs.writeFileSync(nbPath,JSON.stringify(l,null,2),"utf8");
}

var client=createClient({baseUrl:baseUrl,apiKey:apiKey,model:model});

/* سؤال على الترمينال. لو مفيش ترمينال (سكربت/CI) الإجابة الافتراضية «لأ». */
async function ask(q){
  if(!process.stdin.isTTY) return false;
  var rl=readline.createInterface({input:process.stdin,output:process.stdout});
  var a=await new Promise(function(res){ rl.question(q+" [y/N] ",res); });
  rl.close();
  return /^y(es)?$/i.test(String(a||"").trim());
}

var stepNo=0;
var limit=parseInt(arg("limit","6"),10)||6;

console.log("المهمة: "+task);
console.log("الموديل: "+model+" · "+baseUrl);

var out=await runAgent(task,{
  call:client.call,
  store:loadStore(),
  name:arg("name",""),
  lang:arg("lang","ar"),
  limit:limit,
  onStep:function(row){
    stepNo++;
    console.log("\n["+stepNo+"/"+limit+"] "+row.tool+" · "+row.input);
    console.log("   → "+String(row.out||"").split("\n").join("\n     "));
  },
  askNotebook:async function(query){
    console.log("\nالوكيل عايز يقرا الدفتر (بحث: «"+query+"»).");
    var yes=await ask("تفتح الدفتر؟");
    return {granted:yes,line:yes?"اتفتح":"مقفول"};
  }
});

console.log("\n"+out.answer);
console.log("\n("+out.via+")");

if(out.card){
  console.log("\nكارت متجهّز — لسه ماتحفظش:");
  console.log("  "+out.card.title);
  (out.card.points||[]).forEach(function(p){ console.log("   - "+p); });
  var yes=await ask("احفظه في الدفتر؟");
  if(yes){
    saveStore(commitCard(loadStore(),out.card));
    console.log("اتحفظ في "+nbPath);
  }else{
    console.log("ماحفظتش.");
  }
}
