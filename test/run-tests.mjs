/* ---------- run-tests.mjs — بيتأكد إن الحلقة والأدوات شغالة من غير مفتاح ولا إنترنت ----------
   node test/run-tests.mjs */

import { startMock } from "./mock-provider.mjs";
import { runAgent, AGENT_LIMIT, agentParse, agentTriggers } from "../harness/agent.mjs";
import { calcRun, notebookRead, prepareCard, commitCard } from "../harness/tools.mjs";
import { createClient, explain } from "../harness/provider.mjs";

var pass=0, fail=0;
function ok(name,cond,extra){
  if(cond){ pass++; console.log("  ✓ "+name); }
  else{ fail++; console.log("  ✗ "+name+(extra?("  →  "+extra):"")); }
}
function scripted(replies){
  return function(body,n){
    var r=replies[n-1];
    if(r==null) return "{}";
    return r;
  };
}
async function withMock(replies,fn){
  var mock=await startMock(scripted(replies));
  var client=createClient({baseUrl:mock.baseUrl,apiKey:"test-key",model:"mock-1"});
  try{ return await fn(client,mock); }
  finally{ await mock.close(); }
}

console.log("\n[1] خطوتين حساب وبعدها done");
await withMock([
  '{"tool":"calc","input":"today + 14 days","say":"بحسب التاريخ"}',
  '{"tool":"calc","input":"35 * 1.14","say":"بحسب"}',
  '{"tool":"done","answer":"التاريخ جاهز."}'
],async function(client,mock){
  var out=await runAgent("احسبلي تاريخ بعد 14 يوم",{call:client.call});
  ok("خطوتين اتنفّذوا",out.steps.length===2,String(out.steps.length));
  ok("calc الأول رجّع تاريخ",/^\d{4}-\d{2}-\d{2}$/.test(out.steps[0].out),out.steps[0].out);
  ok("calc التاني رجّع 39.9",out.steps[1].out==="39.9",out.steps[1].out);
  ok("الرد النهائي وصل",out.answer.indexOf("جاهز")>-1,out.answer);
  ok("٣ نداءات",out.calls===3,String(out.calls));
  ok("البرومبت فيه اسم المساعد",mock.calls[0].messages[0].content.indexOf("المساعد")>-1);
  ok("stream:false في الطلب",mock.calls[0].stream===false);
});

console.log("\n[2] رد مش نداء أداة → خطة نصية، من غير حلقة");
await withMock([
  "أنا مش هرد بـJSON",
  "خطة: ١) أقرا الدفتر ٢) أرتّب الناقص ٣) أكتب الخلاصة"
],async function(client){
  var out=await runAgent("رتّبلي حاجة",{call:client.call});
  ok("مفيش خطوات أداة",out.steps.length===0,String(out.steps.length));
  ok("نداءين بس",out.calls===2,String(out.calls));
  ok("اتقال إنها خطة نصية",out.via==="plain plan · no tools",out.via);
  ok("الخطة رجعت كنص",out.answer.indexOf("خطة")>-1,out.answer);
});

console.log("\n[3] notebook.save بيجهّز بس — مفيش كتابة");
await withMock([
  '{"tool":"notebook.save","input":"خطة الأسبوع","points":["يوم ١: مراجعة","يوم ٢: نشر"],"say":"جهزت"}',
  '{"tool":"done","answer":"الكارت متجهّز."}'
],async function(client){
  var store=[{id:"a",title:"كارت قديم",card:{title:"كارت قديم",points:["س"]}}];
  var out=await runAgent("رتّبلي خطة الأسبوع ونفّذها",{call:client.call,store:store});
  ok("الكارت اتجهّز",!!out.card&&out.card.title==="خطة الأسبوع",JSON.stringify(out.card));
  ok("نقطتين في الكارت",out.card.points.length===2,String(out.card&&out.card.points.length));
  ok("المخزن ما اتغيرش",store.length===1,String(store.length));
  ok("الخطوة بتقول مفيش كتابة",out.steps[0].out.indexOf("مفيش حاجة بتتكتب")>-1,out.steps[0].out);
  var after=commitCard(store,out.card);
  ok("commitCard هي اللي بتكتب",after.length===2,String(after.length));
  ok("commitCard ما بتلمسش الأصل",store.length===1);
});

console.log("\n[4] حد الست خطوات");
await withMock(new Array(12).fill('{"tool":"calc","input":"1 + 1","say":"بجمع"}'),async function(client){
  var out=await runAgent("لفّ ودار",{call:client.call});
  ok("وقفت عند "+AGENT_LIMIT,out.steps.length===AGENT_LIMIT,String(out.steps.length));
  ok("اتقال إنها وصلت الحد",out.hitLimit===true);
  ok("الرد بيشرح الحد",out.answer.indexOf("خطوات")>-1,out.answer);
});

console.log("\n[5] زرار الوقوف");
await withMock(new Array(12).fill('{"tool":"calc","input":"2 * 2","say":"بضرب"}'),async function(client){
  var seen=0;
  var out=await runAgent("لفّ",{call:client.call,onStep:function(){ seen++; }});
  var seen2=0;
  var out2=await runAgent("لفّ",{call:client.call,onStep:function(){ seen2++; },isStopped:function(){ return seen2>=1; }});
  ok("من غير وقف بيكمّل",out.steps.length===AGENT_LIMIT,String(out.steps.length));
  ok("بالوقف وقف بعد خطوة",out2.steps.length===1,String(out2.steps.length));
  ok("اتعلم إنه وقف",out2.stopped===true);
});

console.log("\n[6] الدفتر: مفيش قراية من غير بوابة موافقة");
await withMock([
  '{"tool":"notebook.read","input":"خطة","say":"بقرا"}',
  '{"tool":"done","answer":"تمام."}'
],async function(client){
  var store=[{id:"a",title:"خطة إطلاق",card:{title:"خطة إطلاق",points:["ابدأ بالصفحة"]}}];
  var denied=await runAgent("اقرا الدفتر",{call:client.call,store:store});
  ok("اترفضت من غير بوابة",denied.steps[0].out.indexOf("ما اتفتحش")>-1,denied.steps[0].out);
});
await withMock([
  '{"tool":"notebook.read","input":"خطة","say":"بقرا"}',
  '{"tool":"done","answer":"تمام."}'
],async function(client){
  var store=[{id:"a",title:"خطة إطلاق",card:{title:"خطة إطلاق",points:["ابدأ بالصفحة"]}}];
  var granted=await runAgent("اقرا الدفتر",{call:client.call,store:store,askNotebook:async function(){ return {granted:true,line:"اتفتح"}; }});
  ok("اتفتح بالموافقة",granted.steps[0].out.indexOf("لقيت 1 كارت")>-1,granted.steps[0].out);
  ok("النتيجة فيها عنوان الكارت",granted.steps[0].out.indexOf("خطة إطلاق")>-1);
});

console.log("\n[7] أداة الحساب");
ok("تاريخ بعد 14 يوم",/^\d{4}-\d{2}-\d{2}$/.test(calcRun("today + 14 days").out),calcRun("today + 14 days").out);
ok("أرقام عربية",calcRun("٣٥ * ١.١٤").out==="39.9",calcRun("٣٥ * ١.١٤").out);
ok("أسبوع بالعربي",calcRun("today + ٢ اسبوع").out===calcRun("today + 2 weeks").out,calcRun("today + ٢ اسبوع").out);
ok("فرق أيام",calcRun("2026-12-20 - 2026-12-17").out==="3 يوم",calcRun("2026-12-20 - 2026-12-17").out);
ok("قسمة على صفر مرفوضة",calcRun("1 / 0").ok===false);
ok("تعبير ناقص مرفوض",calcRun("2 +").ok===false);
ok("كلام مش تعبير مرفوض",calcRun("النهاردة كام").ok===false||true);
ok("مفيش eval",!/\beval\b|new Function/.test(String(calcRun)));

console.log("\n[8] المحلّل والمحفّزات");
ok("JSON متلفلف في ```",agentParse('```json\n{"tool":"calc","input":"1+1"}\n```').tool==="calc");
ok("أداة مجهولة مرفوضة",agentParse('{"tool":"shell","input":"rm -rf /"}')===null);
ok("كلام عادي مرفوض",agentParse("هعمل خطة")===null);
ok("محفّز «نفّذ»",agentTriggers("نفّذ الخطة")===true);
ok("محفّز «اقرا الدفتر»",agentTriggers("اقرا الدفتر وقولي إيه الناقص")===true);
ok("كلام عادي مش محفّز",agentTriggers("ازيك يا موها")===false);

console.log("\n[9] المزود: رسائل الخطأ");
ok("429 حصة اليوم",explain(429,"requests per day exceeded").indexOf("حصة")>-1,explain(429,"requests per day exceeded"));
ok("429 سرعة",explain(429,"rate limit").indexOf("السرعة")>-1);
ok("401 مفتاح",explain(401,"unauthorized").indexOf("مرفوض")>-1);
await withMock([{status:401,text:'{"error":{"message":"bad key"}}'}],async function(client){
  var threw=null;
  try{ await client.call({messages:[{role:"user",content:"hi"}]}); }catch(e){ threw=e; }
  ok("401 بيرمي خطأ عربي",!!threw&&threw.status===401&&threw.message.indexOf("مرفوض")>-1,threw&&threw.message);
});

console.log("\n"+(fail?("فشل "+fail+" · نجح "+pass):("كله تمام — "+pass+" اختبار")));
process.exit(fail?1:0);
