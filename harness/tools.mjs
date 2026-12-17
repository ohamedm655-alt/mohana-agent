/* ---------- tools.mjs — الأدوات الثلاثة، من غير أي وصول للعالم بره ----------
   tools.mjs — the three tools. No web access, no code execution, nothing that
   reaches outside the machine the harness runs on.

   Ported from the app's page (assets/index.html, v138): calcRun and agentNoteRead.
   calcRun is copied as it ships. agentNoteRead loses the card-HTML formatting the
   page does for its own UI and flattens the card to text instead. */

/* --- أداة الحساب والتواريخ: محلّل صغير، من غير eval --- */
export function calcRun(input){
  var s=String(input||"").trim().toLowerCase();
  var ar={"٠":"0","١":"1","٢":"2","٣":"3","٤":"4","٥":"5","٦":"6","٧":"7","٨":"8","٩":"9"};
  s=s.replace(/[٠-٩]/g,function(d){ return ar[d]; });
  s=s.replace(/أسبوع|اسبوع|اسابيع|أسابيع/g,"week").replace(/يوم|أيام|ايام/g,"day")
     .replace(/شهر|شهور|أشهر|اشهر/g,"month").replace(/سنة|سنين|سنوات/g,"year")
     .replace(/النهاردة|انهاردة|اليوم|now/g,"today");
  var today=new Date(); today.setHours(0,0,0,0);
  function fmt(d){ return d.getFullYear()+"-"+("0"+(d.getMonth()+1)).slice(-2)+"-"+("0"+d.getDate()).slice(-2); }
  function dparse(x){
    x=String(x||"").trim();
    if(x==="today") return new Date(today.getTime());
    var m=/^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(x);
    if(m) return new Date(+m[1],(+m[2])-1,+m[3]);
    var m2=/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(x);
    if(m2) return new Date(+m2[3],(+m2[2])-1,+m2[1]);
    return null;
  }
  var mAdd=/^(today|\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\/\d{1,2}\/\d{4})\s*([+-])\s*(\d+)\s*(day|week|month|year)s?$/.exec(s);
  if(mAdd){
    var d0=dparse(mAdd[1]); if(!d0) return {ok:false,out:"مش فاهم التاريخ: "+mAdd[1]};
    var n=+mAdd[3]*(mAdd[2]==="-"?-1:1), u=mAdd[4];
    if(u==="day") d0.setDate(d0.getDate()+n);
    if(u==="week") d0.setDate(d0.getDate()+n*7);
    if(u==="month") d0.setMonth(d0.getMonth()+n);
    if(u==="year") d0.setFullYear(d0.getFullYear()+n);
    return {ok:true,out:fmt(d0)};
  }
  var mDiff=/^(today|\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\/\d{1,2}\/\d{4})\s*-\s*(today|\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\/\d{1,2}\/\d{4})$/.exec(s);
  if(mDiff){
    var a=dparse(mDiff[1]), b=dparse(mDiff[2]);
    if(!a||!b) return {ok:false,out:"مش فاهم التاريخين"};
    var days=Math.round((a-b)/86400000);
    return {ok:true,out:days+" يوم"};
  }
  if(!/^[-+*/(). 0-9]+$/.test(s)) return {ok:false,out:"مش فاهم التعبير: "+input};
  var toks=s.match(/\d+\.?\d*|[-+*/()]/g)||[];
  var prec={"+":1,"-":1,"*":2,"/":2}, out=[], ops=[];
  var bad=false;
  toks.forEach(function(t){
    if(/^\d/.test(t)) out.push(parseFloat(t));
    else if(t==="(") ops.push(t);
    else if(t===")"){ while(ops.length&&ops[ops.length-1]!=="(") out.push(ops.pop()); ops.pop(); }
    else { while(ops.length&&prec[ops[ops.length-1]]>=prec[t]) out.push(ops.pop()); ops.push(t); }
  });
  while(ops.length){ var o=ops.pop(); if(o==="("||o===")") bad=true; else out.push(o); }
  if(bad) return {ok:false,out:"قوسين مش مظبوطين"};
  var st=[];
  out.forEach(function(t){
    if(typeof t==="number"){ st.push(t); return; }
    var b=st.pop(), a=st.pop();
    if(a===undefined||b===undefined){ bad=true; return; }
    if(t==="+") st.push(a+b); else if(t==="-") st.push(a-b);
    else if(t==="*") st.push(a*b); else if(t==="/") st.push(b===0?NaN:a/b);
  });
  if(bad||st.length!==1||isNaN(st[0])) return {ok:false,out:"مش قادر أحسب ده"};
  var r=st[0];
  r=Math.round(r*10000)/10000;
  return {ok:true,out:String(r)};
}

/* --- الدفتر: قراية بس، والمخزن بييجي من بره (ملف في الـCLI، وأي مخزن يمرره المستدعي) --- */
function flatten(v){
  if(v==null) return "";
  if(typeof v==="string") return v;
  if(typeof v==="number"||typeof v==="boolean") return String(v);
  if(Array.isArray(v)) return v.map(flatten).filter(Boolean).join(" — ");
  if(typeof v==="object"){
    return Object.keys(v).map(function(k){ return flatten(v[k]); }).filter(Boolean).join(" — ");
  }
  return "";
}

export function notebookRead(store,query){
  var l=Array.isArray(store)?store:[];
  if(!l.length) return {ok:true,out:"الدفتر فاضي — مفيش ولا كارت محفوظ."};
  var q=String(query||"").trim().toLowerCase();
  var hits=l.filter(function(it){
    if(!q) return true;
    var blob=(String(it.title||"")+" "+JSON.stringify(it.card||it)).toLowerCase();
    return blob.indexOf(q)>-1;
  });
  if(!hits.length) return {ok:true,out:"مفيش كارت في الدفتر فيه «"+query+"». الدفتر فيه "+l.length+" كارت."};
  var lines=hits.slice(0,4).map(function(it,i){
    return (i+1)+") "+String(it.title||"")+" — "+flatten(it.card||it).replace(/\s+/g," ").trim().slice(0,180);
  });
  return {ok:true,out:"لقيت "+hits.length+" كارت:\n"+lines.join("\n")};
}

/* --- حفظ الكارت: بيتجهّز بس. مفيش كتابة غير لما صاحب الجهاز يدوس حفظ --- */
export function prepareCard(step){
  var title=String(step.input||"").trim()||"كارت";
  var points=(Array.isArray(step.points)?step.points:[]).filter(Boolean);
  return {title:title,points:points.length?points:[String(step.say||title)],next:String(step.say||"")};
}

/* الحفظ الحقيقي — الدالة دي هي «الضغطة». الـCLI بيندهها بعد ما يسأل. */
export function commitCard(store,card){
  var l=Array.isArray(store)?store.slice():[];
  l.push({id:"card-"+Date.now().toString(36),title:card.title,shape:"generic",card:card,savedAt:new Date().toISOString()});
  return l;
}
