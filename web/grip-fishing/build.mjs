import {build} from 'esbuild';
import {bake} from './tools/bake.mjs';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const read = p=>fs.readFileSync(p,'utf8');
const {outputFiles:[bundle]} = await build({
  entryPoints:['src/main.js'], bundle:true, minify:true, write:false,
  loader:{'.png':'dataurl','.csv':'text'}, target:'es2022',format:'esm',
  define:{__RELIEF_DATA__:JSON.stringify(bake().packed)}
});
const html = read('src/page.html')
  .replace('/*styles*/',()=>read('src/style.css'))
  .replace('/*app*/',()=>bundle.text.replaceAll('</script','<\\/script'))
  .replace('<!--license-->',()=> '<!--\n'+read('node_modules/three/LICENSE')+'\n-->');
fs.writeFileSync('index.html',html);
console.log('Grip Fishing · index.html',Buffer.byteLength(html),'bytes');
