const fs=require('fs')
const js=require('esbuild').buildSync({entryPoints:['app.js'],bundle:true,write:false,minify:true,legalComments:'inline',target:'es2020'}).outputFiles[0].text
fs.writeFileSync('index.html',fs.readFileSync('view.html','utf8').replace('/*APP*/',()=>js.replace(/<\/script/gi,'<\\/script'))+'\n<!--'+fs.readFileSync('node_modules/three/LICENSE','utf8')+'-->')
