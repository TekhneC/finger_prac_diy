// Standalone art review, excluded from the player build.
import {bundle} from './bundle.mjs';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
process.chdir(fileURLToPath(new URL('..',import.meta.url)));
const script=await bundle("import './study/details.js'",true,true);
const page=fs.readFileSync('study/details.html','utf8')
  .replace('/*bundle*/',()=>script.replaceAll('</script','<\\/script'))
  .replace('<!--license-->',()=> '<!--\n'+fs.readFileSync('node_modules/three/LICENSE','utf8')+'\n-->');
fs.mkdirSync('test-output/impact',{recursive:true});
fs.writeFileSync('test-output/impact/GripFishing-v0.9.1-details.html',page);
console.log('GripFishing-v0.9.1-details.html',Buffer.byteLength(page),'bytes');