import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { buildServer } from './server.mjs';
import { checkEnquiry } from './validation.mjs';

const valid={email:'Pat.Lee+project@ADVERSYL.COM',service:'API security',scope:'Review our API & SOC 2 readiness.\nTarget date — 12 July.'};
test('business aliases, punctuation and international project descriptions',()=>{
  for(const email of ['support@adversyl.com',"o'brien@projects.north-star.co.uk",'a@xy.dev','Chris_T@company.co.in']){
    assert.equal(checkEnquiry({...valid,email}).ok,true,email);
  }
  for(const scope of ['Review sign-in, staff access & customer privacy.','Penetration testing for Android v2.1 and iOS by Q3.','SOC 2','We need an SQL injection review.','सुरक्षा समीक्षा आवश्यक है।','équipe de sécurité','我们需要安全评估。']){
    assert.equal(checkEnquiry({...valid,scope}).ok,true,scope);
  }
  assert.equal(checkEnquiry(valid).values.email,'Pat.Lee+project@adversyl.com');
});
test('malformed, personal, reserved and disposable addresses are rejected',()=>{
  const reject=['','name','no@domain','x@gmail.com','x@usa.mailinator.com','foo@Hotmail.Co.Uk',
    'p@proton.me','p@GMAIL.com','t@outlook.com','s@yahoo.co.in','x@EXAMPLE.org','m@foo.gmai.com',
    'a@@company.com','..a@company.com','a..b@company.com','a.@company.com','name@company..com',
    'job@local.invalid','a@127.0.0.1','a@intranet','x@-org.com','x@org-.com','a.b@domain.zzzzzzz',
    'abc\n@adversyl.com','m@adversyl.com\r\n','x@adve\u200brsyl.com','joe@org.com,another@org.com',
    'a'.repeat(65)+'@office.dev','a@'+'b'.repeat(64)+'.org',[],{},42,null];
  for(const email of reject)assert.ok(checkEnquiry({...valid,email}).errors.email,String(email));
});
test('only plain project text, expected services and valid limits are accepted',()=>{
  for(const scope of ['','  ','\r\n','<b>markup</b>','&lt;strong&gt;','www.example.org','Visit https://example.org',
    'Untrusted\u202ebidi','Hidden\u0000byte','Review\nBcc: private','Review\nSubject: sample','%3Ctag%3E',
    '＜tag＞','Review = code','a'.repeat(801),{},[],1,null]){
    assert.ok(checkEnquiry({...valid,scope}).errors.scope,String(scope));
  }
  assert.ok(checkEnquiry({...valid,scope:'a'.repeat(800)}).ok);
  for(const service of ['','Other','<b>service</b>','API security\n',[],1]){
    assert.ok(checkEnquiry({...valid,service}).errors.service,String(service));
  }
});

async function fixture(t,{lookup=async()=>[{exchange:'mail.organization.co.uk'}],reply={success:true}}={}){
  const messages=[];
  const origin='https://adversyl.com';
  const server=buildServer({lookup,origin,send:async(url,{body})=>{
    messages.push([url,Object.fromEntries(body)]);
    return Response.json(reply);
  }});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const base='http://127.0.0.1:'+server.address().port;
  const post=(data,headers={})=>fetch(base+'/api/enquiry',{
    method:'POST',body:JSON.stringify(data),headers:{origin,'Content-Type':'application/json',...headers}
  });
  return {messages,post,base};
}
test('server rejects invalid requests before DNS and delivery',async t=>{
  let count=0;
  const f=await fixture(t,{lookup:async()=>{count++;return []}});
  assert.equal((await f.post(valid,{origin:'https://example.org'})).status,403);
  assert.equal((await f.post(valid,{'Content-Type':'text/plain'})).status,415);
  assert.equal((await f.post({...valid,service:'Unlisted'})).status,422);
  assert.equal((await f.post({...valid,email:'name@gmail.com'})).status,422);
  assert.equal((await f.post({...valid,scope:'<b>markup</b>'})).status,422);
  assert.equal((await f.post({...valid,_cc:'test@example.org'})).status,400);
  assert.equal((await f.post({...valid,scope:'a'.repeat(8200)})).status,413);
  assert.equal((await f.post(valid)).status,429);
  assert.equal(count,0);
  assert.equal(f.messages.length,0);
});
test('nonexistent domains, null MX and transient DNS failures block delivery',async t=>{
  for(const [lookup,code] of [
    [async()=>[],'mail_domain'],[async()=>[{exchange:'.'}],'mail_domain'],
    [async()=>{throw Object.assign(new Error(),{code:'ENOTFOUND'})},'mail_domain'],
    [async()=>{throw new Error('DNS unavailable')},'dns_unavailable']
  ]){
    const f=await fixture(t,{lookup});
    assert.equal((await (await f.post(valid)).json()).code,code);
    assert.equal(f.messages.length,0);
  }
});
test('server-rendered HTML uses the local endpoint and only approved fields are forwarded',async t=>{
  const f=await fixture(t);
  const page=await fetch(f.base+'/');
  assert.match(page.headers.get('Content-Security-Policy'),/connect-src 'self'/);
  assert.match(await page.text(),/action="\/api\/enquiry"/);
  assert.equal((await fetch(f.base+'/_server/server.mjs')).status,404);
  const response=await f.post(valid);
  assert.equal((await response.json()).success,true);
  assert.deepEqual(f.messages,[['https://formsubmit.co/ajax/info@adversyl.com',{
    ...valid,email:'Pat.Lee+project@adversyl.com',_subject:'Adversyl | New website enquiry',_template:'table'
  }]]);
});
test('delivery must be confirmed',async t=>{
  for(const [reply,code] of [[{success:'false'},'delivery'],[{message:'Activation required',success:true},'activation']]){
    const f=await fixture(t,{reply});
    const response=await (await f.post(valid)).json();
    assert.equal(response.success,false);
    assert.equal(response.code,code);
  }
});

import { readFileSync } from 'node:fs';
import { withCurrentPolicy } from './sync.mjs';
test('standalone HTML uses the exact server rules',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  assert.ok(html===withCurrentPolicy(html),'Run node _server/sync.mjs');
});
