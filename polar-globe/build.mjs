import {createHash} from 'node:crypto';
import {mkdtempSync,writeFileSync,readFileSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
const file='polar-globe/polar-bear.webm';
const digest='cb3dd18a39f51fb5e4d74ca005274365565ee07f0b4e9995da099ba30c916ede';
function matches(data){return createHash('sha256').update(data).digest('hex')===digest;}
if(!existsSync(file)||!matches(readFileSync(file))){
  const address=process.env.RENDER_EXTERNAL_URL;
  let restored=false;
  if(address){
    try{
      const response=await fetch(new URL('/polar-bear.webm',address),{signal:AbortSignal.timeout(4000)});
      if(response.ok&&response.headers.get('content-length')==='3216266'){
        const data=Buffer.from(await response.arrayBuffer());
        if(matches(data)){writeFileSync(file,data);restored=true;}
      }
      if(!restored)await response.body?.cancel().catch(()=>{});
    }catch{}
  }
  if(!restored){
    const dir=mkdtempSync(join(tmpdir(),'globe-media-'));
    try{
      const bundle=JSON.parse(process.env.GLOBE_MEDIA_TOOLS);
      for(const n of ['library_file_transfer.py','library_hosted_apps.py'])writeFileSync(join(dir,n),bundle[n],{mode:0o600});
      const result=spawnSync('python3',[join(dir,'library_file_transfer.py'),'materialize',join(process.cwd(),file),'--expected-sha256',digest],{input:process.env.GLOBE_MEDIA_TRANSFER,encoding:'utf8',timeout:90000});
      if(result.status!==0)throw Error('The approved globe artwork could not be installed and verified. Exit '+result.status);
    }finally{rmSync(dir,{recursive:true,force:true});}
  }
}
if(!matches(readFileSync(file)))throw Error('Globe artwork digest mismatch');
console.log('Verified original transparent globe artwork, 3216266 bytes.');