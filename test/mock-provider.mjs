/* مزود وهمي متوافق مع OpenAI — بيشتغل على 127.0.0.1 وبيرد بالسكريبت اللي بنحدده.
   A mock OpenAI-compatible endpoint: the handler decides what the "model" replies. */
import http from "node:http";

export function startMock(handler){
  var calls=[];
  var server=http.createServer(function(req,res){
    var body="";
    req.on("data",function(c){ body+=c; });
    req.on("end",function(){
      var parsed={};
      try{ parsed=JSON.parse(body||"{}"); }catch(e){}
      calls.push(parsed);
      var r;
      try{ r=handler(parsed,calls.length); }catch(e){ r={status:500,text:String(e&&e.message||e)}; }
      if(r&&r.status&&r.status!==200){
        res.writeHead(r.status,{"Content-Type":"application/json"});
        res.end(r.text||JSON.stringify({error:{message:"mock error"}}));
        return;
      }
      var content=typeof r==="string"?r:((r&&r.content)||"");
      res.writeHead(200,{"Content-Type":"application/json"});
      res.end(JSON.stringify({choices:[{message:{role:"assistant",content:content}}]}));
    });
  });
  return new Promise(function(resolve){
    server.listen(0,"127.0.0.1",function(){
      var port=server.address().port;
      resolve({
        baseUrl:"http://127.0.0.1:"+port,
        calls:calls,
        close:function(){ return new Promise(function(r){ server.close(r); }); }
      });
    });
  });
}
