const fs=require('node:fs'),path=require('node:path')
const roots=[__dirname,path.resolve(__dirname,'../../../web/grip-fishing')]
const esbuild=require(require.resolve('esbuild',{paths:roots}))
// Let Node resolve modules so the bundler needn't scan ancestors outside this checkout.
const three=path.dirname(require.resolve('three',{paths:roots}))
const files={name:'project',setup(build){
  build.onResolve({filter:/.*/},({path:p,importer})=>({
    path:p==='three'?path.join(three,'three.module.js'):p.startsWith('three/')?
      path.resolve(three,'..',p.slice(6)):path.resolve(importer?path.dirname(importer):__dirname,p),
    namespace:'project'
  }))
  build.onLoad({filter:/.*/,namespace:'project'},({path:p})=>({contents:fs.readFileSync(p,'utf8'),loader:'js'}))
}}
async function run(){
const js=(await esbuild.build({entryPoints:['./app.js'],plugins:[files],bundle:true,write:false,minify:true,legalComments:'inline',target:'es2020'})).outputFiles[0].text
const license=fs.readFileSync(path.resolve(path.dirname(require.resolve('three',{paths:roots})),'../LICENSE'),'utf8')
const html=fs.readFileSync(path.join(__dirname,'view.html'),'utf8')
fs.writeFileSync(path.join(__dirname,'index.html'),html.replace('/*APP*/',()=>js.replace(/<\/script/gi,'<\\/script'))+'\n<!--'+license+'-->')
const {assembly}=await import('./assembly.js')
const {defaults}=await import('./balance.js')
fs.writeFileSync(path.join(__dirname,'R02-assembly.svg'),assembly(defaults))
}
run().catch(err=>{console.error(err);process.exitCode=1})
