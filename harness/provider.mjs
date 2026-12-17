/* ---------- provider.mjs — أي مزود متوافق مع OpenAI ----------
   Any OpenAI-compatible chat-completions endpoint. Same request the app makes
   (POST {base}/chat/completions, bearer key, stream:false), so the harness runs
   on the same free providers the app is set up for.

   No SDK, no dependency: global fetch, which Node 18+ and every browser have. */

export function createClient(opts){
  var o=opts||{};
  var base=String(o.baseUrl||"").replace(/\/+$/,"");
  if(!base) throw new Error("createClient needs baseUrl");
  var key=String(o.apiKey||"");
  var model=String(o.model||"");
  if(!model) throw new Error("createClient needs model");
  var f=o.fetchImpl||globalThis.fetch;
  var timeoutMs=o.timeoutMs||90000;

  async function call(body){
    var b=body||{};
    var payload={
      model:model,
      messages:b.messages||[],
      stream:false,
      temperature:(b.temperature==null?0.3:b.temperature),
      max_completion_tokens:(b.max_completion_tokens==null?600:b.max_completion_tokens)
    };
    var ctrl=typeof AbortController!=="undefined"?new AbortController():null;
    var t=ctrl?setTimeout(function(){ ctrl.abort(); },timeoutMs):null;
    var res;
    try{
      res=await f(base+"/chat/completions",{
        method:"POST",
        headers:key?{"Content-Type":"application/json","Authorization":"Bearer "+key}:{"Content-Type":"application/json"},
        body:JSON.stringify(payload),
        signal:ctrl?ctrl.signal:undefined
      });
    }finally{ if(t) clearTimeout(t); }
    if(!res.ok){
      var raw="";
      try{ raw=await res.text(); }catch(e){}
      var err=new Error(explain(res.status,raw));
      err.status=res.status;
      err.raw=raw;
      throw err;
    }
    var j=await res.json();
    var msg=j&&j.choices&&j.choices[0]&&j.choices[0].message;
    return String((msg&&msg.content)||"").trim();
  }
  return {call:call,model:model,baseUrl:base};
}

/* رسالة عربية واضحة بدل ما الطلب يفشل في صمت */
export function explain(status,raw){
  var low=String(raw||"").toLowerCase();
  if(status===401||status===403) return "المفتاح مرفوض ("+status+"). اتأكد إنه صح وإنه لسه شغال على المزود ده.";
  if(status===429){
    var day=(low.indexOf("per day")>-1||low.indexOf("tpd")>-1||low.indexOf("rpd")>-1);
    return day
      ? "خلصت حصة المزود المجانية النهاردة (429). غيّر المزود أو استنى بكرة."
      : "المزود بيحدّ السرعة دلوقتي (429). استنى شوية أو غيّر المزود.";
  }
  if(status===404) return "الموديل أو العنوان مش موجود (404). راجع اسم الموديل والـbase URL.";
  if(status>=500) return "المزود وقع ("+status+"). جرّب تاني أو غيّر المزود.";
  return "الطلب فشل ("+status+"). "+String(raw||"").slice(0,200);
}
