import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('index.html',import.meta.url));
const probe=readFileSync(new URL('tools/ble-probe.html',import.meta.url));
createServer((req,res)=>{
  const path=(req.url||'/').split('?')[0];
  if(path==='/'||path==='/index.html')return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}).end(html);
  if(path==='/probe'||path==='/probe.html')return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}).end(probe);
  res.writeHead(404).end();
}).listen(4173,'127.0.0.1',()=>console.log('Grip Fishing  http://127.0.0.1:4173/  |  BLE Probe  http://127.0.0.1:4173/probe'));
