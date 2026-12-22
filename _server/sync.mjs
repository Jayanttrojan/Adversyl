// Keep the self-contained download and the server on the same validation rules.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
export function withCurrentPolicy(html){
  const start='// BEGIN ENQUIRY VALIDATION\n',end='// END ENQUIRY VALIDATION';
  const left=html.indexOf(start),right=html.indexOf(end);
  if(left<0 || right<left)throw new Error('Missing validation markers');
  const combined=(read('domains.mjs')+read('validation.mjs'))
    .replace(/^import .*?;\n/gm,'').replace(/^export /gm,'');
  if(/<\/script/i.test(combined))throw new Error('Invalid content for inline JavaScript');
  return html.slice(0,left)+start+combined+html.slice(right);
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const updated=withCurrentPolicy(read('../index.html'));
  writeFileSync(new URL('../index.html',import.meta.url),updated);
}
