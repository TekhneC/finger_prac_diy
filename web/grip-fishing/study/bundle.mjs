import {build} from 'esbuild';
import {bake} from '../tools/bake.mjs';

export const full=process.argv.includes('--panorama');
export const target=full?'panorama':'peak';
export const folder='test-output/'+target;
const atlas=new Map();
export async function bundle(contents,peak=true,panorama=full){
  if(peak&&!atlas.has(panorama))atlas.set(panorama,bake(panorama).packed);
  const result=await build({stdin:{contents,resolveDir:process.cwd()},bundle:true,write:false,
    loader:{'.png':'dataurl','.csv':'text'},minify:true,target:'es2022',
    define:peak?{__RELIEF_DATA__:JSON.stringify(atlas.get(panorama)),__PANORAMA__:String(panorama)}:{}});
  return result.outputFiles[0].text;
}
