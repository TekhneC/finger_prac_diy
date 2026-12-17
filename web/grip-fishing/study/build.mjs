import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {bundle,folder,full} from './bundle.mjs';

process.chdir(fileURLToPath(new URL('..',import.meta.url)));
const code=await bundle("import './study/view.js';");
const template=fs.readFileSync('study/view.html','utf8');
const html=(full?template.replaceAll('主峰光照','群山光照').replaceAll('主峰样片','v0.7'):template)
  .replace('/*study*/',()=>code.replaceAll('</script','<\\/script'))
  .replace('<!--license-->',()=> '<!--\n'+fs.readFileSync('node_modules/three/LICENSE','utf8')+'\n-->');
const name=full?'GripFishing-v0.7-compare.html':'GripFishing-Peak.html';
fs.mkdirSync(folder,{recursive:true});
fs.writeFileSync(folder+'/'+name,html);
console.log(name,Buffer.byteLength(html),'bytes');
