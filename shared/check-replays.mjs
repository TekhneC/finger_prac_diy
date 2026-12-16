// Run from any working directory. No hardware or npm packages needed.
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
const tmp=mkdtempSync(join(tmpdir(),'cq-replay-'));
try {
  const reports=join(tmp,'reports.json');
  const data=execFileSync('dart',['tool/replay.dart'],{cwd:join(root,'flutter_application'),maxBuffer:8*1024*1024});
  writeFileSync(reports,data);
  execFileSync(process.execPath,['--test','tests/core.test.mjs','tests/session.test.mjs'],{
    cwd:join(root,'web/grip-fishing'),stdio:'inherit',env:{...process.env,CQ_DART_REPORTS:reports}
  });
  const results=Object.values(JSON.parse(data));
  for(const schema of ['cq.report/1','cq.flow/1']){
    console.log('Matched Dart and JS',schema,results.filter(r=>r.schema===schema).length);
  }
} finally {
  rmSync(tmp,{recursive:true,force:true});
}
