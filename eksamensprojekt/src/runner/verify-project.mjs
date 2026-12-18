import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {docker} from './docker-agent.mjs';
import {projectFiles} from './project-edits.mjs';

export const isTest = path => /(^|\/)(__tests__|tests?|specs?)(\/|$)|(^|\/)(test_.*|.*_test|(?:.*[.-])?(?:spec|test))\.[^/]+$/i.test(path);

// --no-renames represents a move as deletion + addition. Compare both the
// current edit (including copied seed tests) and the entire PR against its base.
export function flagsFor(diff) {
  const tokens=diff.split('\0'), flags=new Set();
  for(let i=0;i<tokens.length-1;i+=2){
    const status=tokens[i], path=tokens[i+1];
    if (/(^|\/)\.github(\/|$)/i.test(path)) flags.add('.github/');
    if (status!=='A' && isTest(path)) flags.add('existing tests');
  }
  return [...flags];
}

export async function inspectChanges(git,baseline) {
  const base=(await git(['merge-base','origin/main','HEAD'])).stdout.trim();
  if (!base) throw Error('Missing PR base');
  const flags=new Set();
  for(const ref of [baseline,base]) {
    const {stdout}=await git(['diff','--cached','--name-status','--no-renames','-z',ref,'--']);
    for(const f of flagsFor(stdout))flags.add(f);
  }
  return [...flags];
}

// No host mounts or shell. Only selected text files cross stdin.
// The entrypoint and runner checks come from the trusted runner installation.
export const bootstrap=String.raw`
const fs=require('node:fs'),path=require('node:path');
const data=JSON.parse(fs.readFileSync(0,'utf8'));
const root=fs.mkdtempSync('/tmp/check-');
const dir=path.join(root,'project');
fs.mkdirSync(dir);
for(const [file,text] of data.files){
  const dest=path.resolve(dir,file);
  if(!dest.startsWith(dir+path.sep))throw Error('Invalid path');
  fs.mkdirSync(path.dirname(dest),{recursive:true});
  fs.writeFileSync(dest,text,{flag:'wx'});
}
process.chdir(dir);
fs.writeFileSync('../runner.test.mjs',data.suite);
const suites=['../runner.test.mjs'];
if(data.chess){
  fs.writeFileSync('../chess.test.mjs',data.chess);
  suites.push('../chess.test.mjs');
}
for(const file of data.tests)suites.push('./'+file);
const result=require('node:child_process').spawnSync(process.execPath,
  ['--test','--test-concurrency=1','--test-reporter=tap',...suites],
  {timeout:45000,maxBuffer:1048576,encoding:'utf8'});
const lines=(result.stdout||'').trim().split('\n');
function count(key){
  const row=lines.findLast(x=>x.startsWith('# '+key+' '));
  return row ? Number(row.split(' ')[2]) : null;
}
const passed=count('pass'),failed=count('fail');
const reason=['JavaScript syntax','HTML structure','Local references','Project contents']
  .find(x=>lines.some(l=>l.startsWith('not ok ')&&l.includes(' - '+x)));
console.log(JSON.stringify({ok:result.status===0 && passed>0 && failed===0 &&
  count('cancelled')===0 && count('skipped')===0 && count('todo')===0,
  passed,failed,reason,diagnostic:result.status===0 && failed===0 ? undefined : {
    exit:result.status,signal:result.signal,
    tap:(result.stdout||'').slice(-24000),stderr:(result.stderr||'').slice(-4000)
  }}));
`;

export async function verifyProject(folder,timeout,call=docker,onFailure) {
  const name='agentisland-tests-'+randomUUID();
  const started=Date.now();
  let launched=false;
  try {
    const files=await projectFiles(folder);
    const tests=[...files.keys()].filter(f=>isTest(f)&&/\.[cm]?js$/i.test(f));
    if([...files.keys()].some(f=>isTest(f)&&/\.(?:tsx?|jsx|py)$/i.test(f))) {
      return {pass:false,summary:'Unsupported project tests. Configure a test runtime before review.'};
    }
    const suite=await readFile(new URL('./project-suite.txt',import.meta.url),'utf8');
    const chess=files.has('board.js') && files.has('rules.js') ?
      (await readFile(new URL('../../tests/chess.test.mjs',import.meta.url),'utf8'))
        .replace('../factory projects/chess/','./project/') : '';
    const input=JSON.stringify({files:[...files],tests,suite,chess});
    const budget=Math.min(60000,timeout-(Date.now()-started));
    if(budget<=0) throw Error('Expired');
    launched=true;
    const raw=await call(['run','--rm','--pull=never','--name',name,'-i','--network=none',
      '--read-only','--cap-drop=ALL','--security-opt=no-new-privileges','--user','1000:1000',
      '--memory=512m','--cpus=1','--pids-limit=64','--tmpfs','/tmp:rw,nosuid,nodev,noexec,size=64m,mode=1777',
      '--entrypoint','node','agentisland-codex:0.178.0','-e',bootstrap],budget,input);
    const {ok,passed,failed,reason,diagnostic}=JSON.parse(raw);
    if(diagnostic && onFailure)await onFailure({tests,...diagnostic});
    if(!Number.isSafeInteger(passed)||passed<0||!Number.isSafeInteger(failed)||failed<0)throw Error('No test result');
    const pass=ok===true && passed>0 && failed===0;
    const detail=['JavaScript syntax','HTML structure','Local references','Project contents'].includes(reason)?' · '+reason:'';
    return {pass,summary:'node --test · '+(pass?'PASS':'FAIL')+' · '+passed+' passed, '+failed+
      ' failed · '+tests.length+' project test files'+(chess?' + chess suite':'')+detail};
  } catch {
    if(launched)await call(['rm','-f',name],5000).catch(()=>{});
    return {pass:false,summary:'Test run incomplete. Check Docker, timeout and project size.'};
  }
}
