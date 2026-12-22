// Shared between the form and the server. Keep every visitor-supplied value as text.
import { tlds, disposableDomains } from './domains.mjs';

const personalDomains = new Set((
  'gmail.com googlemail.com gmail.co.in yahoo.com yahoo.co.uk ymail.com rocketmail.com '+
  'outlook.com hotmail.com live.com msn.com windowslive.com outlook.in hotmail.co.in '+
  'icloud.com me.com mac.com proton.me protonmail.com protonmail.ch pm.me tuta.com tuta.io '+
  'tutanota.com tutamail.com tutanota.de mail.com email.com usa.com consultant.com '+
  'aol.com aim.com gmx.com gmx.net gmx.de web.de mail.ru list.ru inbox.ru bk.ru rambler.ru '+
  'yandex.com yandex.ru ya.ru rediffmail.com rediff.com indiatimes.com sify.com '+
  'zoho.com zohomail.com fastmail.com fastmail.fm hey.com hushmail.com duck.com yahoo.in '+
  'qq.com foxmail.com 126.com 163.com naver.com daum.net libero.it laposte.net orange.fr '+
  'comcast.net att.net verizon.net sbcglobal.net btinternet.com icloudmail.com '+
  'privaterelay.appleid.com simplelogin.com simplelogin.io anonaddy.com mozmail.com '+
  'tempmail.com temp-mail.org 10minutemail.com guerrillamail.com yopmail.com mailinator.com'
).split(' '));
const placeholderDomains = new Set([
  'example.com','example.org','example.net','test.com','test.org','test.net','invalid.com',
  'gmial.com','gmai.com','gamil.com','gmail.co','gmaill.com','hotmial.com','outlok.com','yaho.com'
]);
const workAddressHint = 'Enter a complete work email, such as name@company.com.';
const personalHint = 'Use your organization’s email instead of a personal or temporary address.';
function emailError(value){
  if(!value)return 'Enter your work email.';
  if(value.length>200 || !/^[\x21-\x7e]+$/.test(value))return workAddressHint;
  const parts=value.split('@');
  if(parts.length!==2)return workAddressHint;
  const [local,domain]=parts;
  if(local.length>64 || !/^[a-z0-9][a-z0-9_'-]*(?:[.+][a-z0-9_'-]+)*$/i.test(local))return workAddressHint;
  const labels=domain.split('.');
  if(labels.length<2 || !tlds.has(labels.at(-1)) ||
    !labels.every(label=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)))return workAddressHint;
  // Treat a provider and its subdomains alike. Never match unrelated names by substring.
  for(let i=0;i<labels.length-1;i++){
    const suffix=labels.slice(i).join('.');
    if(placeholderDomains.has(suffix))return 'Use your real work email and check the domain spelling.';
    if(personalDomains.has(suffix)||disposableDomains.has(suffix)||
       /^(?:gmail|googlemail|yahoo|outlook|hotmail|live|yandex|gmx)\.(?:(?:co|com)\.)?[a-z]{2}$/.test(suffix))return personalHint;
  }
  return '';
}

const plainTextHint='Use plain text without links, code or email headers.';
const allowedText=/^[\p{L}\p{M}\p{N}\p{Zs}\n.,?!।॥。、「」'’‘"“”():/@_&+#%*–—\-\p{Sc}]+$/u;
function scopeError(raw,value){
  if(!value)return 'Describe your project and any deadlines.';
  if(raw.length>800 || value.length>800)return 'Keep your project details within 800 characters.';
  // Normalize compatibility forms for inspection and reject hidden control characters.
  const check=raw.normalize('NFKC');
  if(!allowedText.test(check) || /(?:https?|ftp|javascript|vbscript|data|mailto|file)\s*:|\/\/|\bwww\s*\.|%[\da-f]{2}|&(?:#\d+|#x[\da-f]+|lt|gt|colon)\b/i.test(check))return plainTextHint;
  if(/^\s*(?:b?cc|from|to|reply-to|content-type|subject|return-path|mime-version)\s*:/im.test(check) ||
     /^\s*[@+*-]\s*(?:cmd|hyperlink|importxml|webservice)\s*\(/im.test(check) ||
     /(?:--\s*$|\bunion\s+(?:all\s+)?select\b|\b(?:drop|truncate)\s+table\b|\bselect\b[^\n]{0,100}\bfrom\s+[\w.]+|['"]\s*(?:or|and)\s+[\d'"])/im.test(check))return plainTextHint;
  // Reject standalone domain links, including those without a protocol.
  const words=check.toLowerCase().match(/[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu) || [];
  if(words.some(word=>tlds.has(word.split('.').at(-1))))return plainTextHint;
  if(!/\p{L}/u.test(value))return 'Use words to describe what you’d like us to review.';
  return '';
}

const enquiryServices = new Set([
  'Help me choose','Combined security testing and GRC','Web applications','API security',
  'Mobile applications','Network penetration testing','Cloud security','Social engineering & phishing',
  'Security governance & policies','Cyber risk assessments','Third-party risk management',
  'ISO 27001 readiness','SOC 2 readiness','Control reviews & audit support'
]);
export function checkEnquiry(input){
  const rawEmail=typeof input?.email==='string'?input.email:'';
  const rawScope=typeof input?.scope==='string'?input.scope.replace(/\r\n/g,'\n'):'';
  const service=typeof input?.service==='string'?input.service:'';
  const email=rawEmail.replace(/^ +| +$/g,'').replace(/@.*/,domain=>domain.toLowerCase());
  const scope=rawScope.trim().normalize('NFC');
  const errors={
    email:emailError(email),
    service:enquiryServices.has(service)?'':'Select a service from the list.',
    scope:scopeError(rawScope,scope)
  };
  return {ok:!Object.values(errors).some(Boolean),errors,values:{email,service,scope}};
}
