// Optional first-party enquiry endpoint for a Node deployment. No npm dependencies.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { resolveMx } from 'node:dns/promises';
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { checkEnquiry } from './validation.mjs';

const source=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const page=source.replace('action="https://formsubmit.co/info@adversyl.com"','action="/api/enquiry"');
if(!page.includes('action="/api/enquiry"'))throw new Error('Missing enquiry endpoint');
const maxBytes=8192;

function respond(res,status,code){
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
  res.end(JSON.stringify({success:status===200,code}));
}
async function readBody(req){
  const chunks=[];
  let n=0;
  for await(const chunk of req.iterator({destroyOnReturn:false})){
    n+=chunk.length;
    if(n>maxBytes){req.resume();return null}
    chunks.push(chunk);
  }
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
}
function permitRequests(){
  // Bound unauthenticated work before parsing the body or contacting DNS.
  const counters=new Map();
  return ip=>{
    const now=Date.now();
    let item=counters.get(ip);
    if(!item||now>=item.until){
      if(counters.size>=4096){
        for(const [key,value] of counters)if(now>=value.until)counters.delete(key);
        if(counters.size>=4096)return false;
      }
      item={until:now+60000,count:0};
      counters.set(ip,item);
    }
    return ++item.count<=6;
  };
}
async function acceptsMail(domain,lookup){
  let timer;
  try{
    const records=await Promise.race([
      lookup(domain),
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('DNS timeout')),3500)})
    ]);
    // A null MX explicitly says that a domain does not accept email.
    return records.some(r=>r.exchange&&r.exchange!=='.');
  }catch(error){
    if(['ENOTFOUND','ENODATA'].includes(error.code))return false;
    throw error;
  }finally{clearTimeout(timer)}
}

export function buildServer({origin='https://adversyl.com',lookup=resolveMx,send=fetch,token=''}={}){
  const site=new URL(origin);
  if(site.origin!==origin || (site.protocol!=='https:' && !['localhost','127.0.0.1'].includes(site.hostname))){
    throw new Error('Use an HTTPS site origin with no path or trailing slash');
  }
  if(token && !/^[a-z0-9_-]{12,128}$/i.test(token))throw new Error('Invalid provider token');
  const target='https://formsubmit.co/ajax/'+(token||'info@adversyl.com');
  const permit=permitRequests();
  return createServer({requestTimeout:12000,headersTimeout:10000},async (req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','strict-origin');
    const route=req.url.split('?')[0];
    if((req.method==='GET'||req.method==='HEAD') && (route==='/'||route==='/index.html')){
      const nonce=randomBytes(18).toString('base64');
      res.writeHead(200,{
        'Content-Type':'text/html; charset=utf-8',
        'Content-Security-Policy':"default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'unsafe-inline'; img-src 'self' data:; font-src data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
      });
      return res.end(page.replace('<script>','<script nonce="'+nonce+'">'));
    }
    if(route!=='/api/enquiry')return respond(res,404,'missing');
    if(req.method!=='POST')return respond(res,405,'method');
    if(req.headers.origin!==origin)return respond(res,403,'origin');
    if(!permit(req.socket.remoteAddress))return respond(res,429,'limit');
    if(req.headers['content-type']?.split(';')[0].trim().toLowerCase()!=='application/json')return respond(res,415,'type');
    if(Number(req.headers['content-length'])>maxBytes)return respond(res,413,'size');
    let request;
    try{request=await readBody(req)}catch{return respond(res,400,'input')}
    if(request===null)return respond(res,400,'input');
    if(typeof request!=='object'||Object.keys(request).sort().join(',')!=='email,scope,service'){
      return respond(res,400,'input');
    }
    const result=checkEnquiry(request);
    if(!result.ok)return respond(res,422,'input');
    const {email,scope,service}=result.values;
    try{
      if(!await acceptsMail(email.split('@')[1],lookup))return respond(res,422,'mail_domain');
    }catch{return respond(res,503,'dns_unavailable')}
    if(res.destroyed)return;
    // Never pass arbitrary keys, header values, destinations or HTML templates through.
    const body=new FormData();
    body.set('email',email);
    body.set('service',service);
    body.set('scope',scope);
    body.set('_subject','Adversyl | New website enquiry');
    body.set('_template','table');
    try{
      const reply=await send(target,{
        method:'POST',body,headers:{Accept:'application/json',Referer:site.href},
        // Allow for slow provider responses while staying inside the browser's 75-second limit.
        signal:AbortSignal.timeout(65000),redirect:'error',credentials:'omit'
      });
      if(reply.status===429)return respond(res,429,'limit');
      const data=await reply.json();
      if(/activat|confirm (your|the) email|verify (your|the) email/i.test(data?.message||'')){
        return respond(res,503,'activation');
      }
      if(!reply.ok||![true,'true'].includes(data?.success))return respond(res,502,'delivery');
      return respond(res,200,'accepted');
    }catch{return respond(res,502,'delivery')}
  });
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  buildServer({origin:process.env.SITE_ORIGIN,token:process.env.FORMSUBMIT_TOKEN}).listen(
    Number(process.env.PORT||3000),process.env.HOST||'127.0.0.1'
  );
}
