import {deflateSync} from 'node:zlib';
import {profile} from '../src/terrain.js';
import {summit,panorama,slices,solarRay,clamp} from '../src/relief.js';
import {extendSections,forestLine} from './range.mjs';

// Hand placed cross-sections through the summit, couloirs, twin needles
// and the lower spur. Rows are [screen y, x0, relief0, x1, relief1, ...].
// Relief is relative to the average incline. Keep all rows x-monotone.
const sections=[
  [76,1000,-19,1154,-12,1180,-2,1196,0,1204,5,1210,-5,1222,2,1250,-10,1416,-18],
  [94,1000,-22,1151,-12,1171,-6,1180,4,1191,-3,1201,10,1207,0,1213,-6,1223,7,1241,-9,1280,-17,1416,-20],
  [112,1000,-20,1149,-12,1160,3,1174,-2,1179,6,1187,-2,1195,17,1205,1,1216,13,1235,-7,1250,1,1260,-9,1280,-18,1416,-20],
  [130,1000,-18,1130,-17,1147,-7,1157,6,1164,-4,1174,8,1185,16,1196,-4,1212,15,1229,-9,1248,10,1255,0,1264,12,1289,-9,1318,-16,1350,-12,1416,-20],
  [150,1000,-20,1119,-17,1137,-6,1151,11,1155,2,1175,16,1191,-4,1208,11,1226,-9,1241,11,1250,3,1262,20,1279,0,1305,-9,1321,2,1332,-7,1348,5,1360,-8,1416,-19],
  [170,1000,-20,1080,-16,1104,-11,1116,10,1125,3,1142,13,1153,9,1161,17,1185,-4,1205,4,1226,-11,1238,14,1248,7,1261,28,1277,6,1299,-9,1327,2,1337,-7,1352,5,1376,-12,1416,-17],
  [190,1000,-27,1053,-14,1069,0,1077,-9,1087,2,1096,-5,1114,17,1121,5,1133,16,1142,9,1161,14,1187,-7,1205,-3,1221,4,1241,15,1251,8,1263,23,1283,0,1309,9,1331,0,1344,8,1354,-4,1378,-10,1416,-15],
  [208,1000,-25,1049,-11,1071,-1,1086,-6,1104,19,1116,4,1123,15,1139,4,1158,29,1181,16,1197,0,1217,-6,1238,-5,1253,4,1269,13,1286,17,1307,32,1324,20,1345,6,1361,-5,1378,-10,1416,-18],
  [227,1000,-16,1059,-6,1085,4,1098,20,1104,7,1118,17,1126,12,1149,32,1161,23,1170,20,1182,8,1196,15,1210,-3,1224,-14,1241,-9,1267,6,1281,21,1305,38,1317,26,1324,30,1352,-3,1371,2,1416,-11],
  [246,1000,-8,1052,-3,1074,10,1094,25,1102,10,1117,23,1129,17,1147,36,1157,24,1169,21,1186,5,1199,13,1213,-5,1229,-22,1243,-4,1261,9,1281,25,1299,38,1319,30,1328,33,1345,10,1368,-3,1386,3,1416,-7],
  [270,1000,-4,1047,3,1079,22,1099,26,1108,17,1124,28,1136,17,1151,36,1167,19,1180,12,1198,13,1212,-11,1237,-23,1247,-8,1264,8,1283,15,1302,40,1319,37,1334,32,1353,13,1371,4,1392,3,1416,-4],
  [294,1000,-1,1056,16,1080,24,1093,17,1106,22,1128,28,1142,19,1157,25,1175,11,1195,9,1215,-6,1239,-19,1262,4,1283,14,1304,27,1330,32,1355,12,1376,5,1416,1],
  [318,1000,3,1054,20,1087,24,1107,22,1139,18,1153,20,1177,3,1197,2,1218,-5,1246,-8,1260,0,1284,7,1309,18,1330,23,1363,9,1416,6],
  [349,1000,8,1075,22,1111,20,1143,14,1171,2,1215,1,1249,6,1282,8,1317,15,1350,11,1416,8],
  [380,1000,7,1101,15,1170,7,1224,6,1280,9,1340,10,1416,6]
];

function proxy(bounds){
  const contours=bounds===panorama?extendSections(sections):sections;
  const rows=contours.map(([y,...xz])=>{
    const row=[];
    for(let i=0;i<xz.length;i+=2){
      const x=xz[i],z=xz[i+1]+(y-76)*.53;
      if(i&&x<=xz[i-2])throw Error('Invalid cross-section at '+x+','+y);
      row.push([(x-bounds[0])*.5,(y-bounds[1])*.5,z*.5]);
    }
    return row;
  });
  // Stitch successive contours by choosing the shorter projected diagonal.
  const triangles=[];
  for(let r=1;r<rows.length;r++){
    const a=rows[r-1],b=rows[r];
    let i=0,j=0;
    while(i<a.length-1||j<b.length-1){
      const top=j===b.length-1||(i<a.length-1&&Math.abs(a[i+1][0]-b[j][0])<Math.abs(a[i][0]-b[j+1][0]));
      triangles.push([a[i],b[j],top?a[++i]:b[++j]]);
    }
  }
  return triangles;
}

function rasterize(triangles,w,h){
  const depth=new Float32Array(w*h).fill(NaN);
  for(const [[x,y,z],[u,v,s],[a,b,c]] of triangles){
    const det=(u-x)*(b-y)-(v-y)*(a-x);
    for(let j=Math.floor(Math.min(y,v,b));j<Math.max(y,v,b);j++){
      for(let i=Math.floor(Math.min(x,u,a));i<Math.max(x,u,a);i++){
        const dx=i+.5-x,dy=j+.5-y;
        const f=(dx*(b-y)-dy*(a-x))/det,g=((u-x)*dy-(v-y)*dx)/det;
        if(f>=-1e-6&&g>=-1e-6&&f+g<=1.000001)depth[i+j*w]=z+f*(s-z)+g*(c-z);
      }
    }
  }
  if(depth.some(Number.isNaN))throw Error('Gap in peak proxy');
  return depth;
}
function smooth(depth,w,h){
  const a=depth.slice();
  for(let y=1;y<h-1;y++)for(let i=y*w+1;i<(y+1)*w-1;i++)
    a[i]=(depth[i]*4+depth[i-1]+depth[i+1]+depth[i-w]+depth[i+w])*.125;
  return a;
}

export function bake(full=true){
  const bounds=full?panorama:summit,w=bounds[2]/2,h=bounds[3]/2;
  const mesh=proxy(bounds);
  let z=rasterize(mesh,w,h);
  for(let i=0;i<3;i++)z=smooth(z,w,h);
  const size=w*h,channels=full?4:2,bytes=new Uint8Array(size*(channels+slices));
  const top=Array.from({length:w},(_,i)=>(profile[bounds[0]+2*i+1]-bounds[1])*.5);
  const foot=Array.from({length:w},(_,i)=>(forestLine(2*i+1)-bounds[1])*.5);
  const smoothstep=t=>{t=clamp(t);return t*t*(3-2*t)};
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
    if(full&&(y<top[x]-3||y>foot[x]+14))continue;
    const i=x+y*w;
    const nx=(z[i-1]-z[i+1])*.5,ny=(z[i+w]-z[i-w])*.5,l=Math.hypot(nx,ny,1);
    bytes[channels*i]=Math.round(127.5*(1+nx/l));
    bytes[channels*i+1]=Math.round(127.5*(1+ny/l));
    if(full){
      const cover=(1-smoothstep((y-foot[x]+6)/17))*smoothstep((2*x-177)/64)*(1-smoothstep((2*x-1500)/66));
      bytes[channels*i+2]=Math.round(255*cover);
      bytes[channels*i+3]=Math.round(255*clamp((foot[x]-y)/Math.max(16,foot[x]-top[x])));
    }
  }
  // Ray march against the projected mesh, independent of camera visibility.
  // A signed horizon clearance gives a soft edge for the finite solar disk.
  for(let k=0;k<slices;k++){
    const [dx,dy,dz]=solarRay(6+12*k/(slices-1));
    for(let x=0;x<w;x++)for(let y=Math.max(0,Math.floor(top[x])-2);y<h;y++){
      const i=x+y*w;
      if(full&&!bytes[channels*i+2])continue;
      let clearance=1;
      for(let d=2;d<(full?w:240);d+=1+d*.039){
        const u=x+dx*d,v=y-dy*d,a=Math.floor(u),b=Math.floor(v);
        if(a<0||a>=w-1||b<0)break;
        // A ray can leave one spur, cross a notch and hit the next peak.
        if(v<top[a]-.5){if(full)continue;break}
        const j=b*w+a,fx=u-a,fy=v-b;
        const hit=(z[j]*(1-fx)+z[j+1]*fx)*(1-fy)+(z[j+w]*(1-fx)+z[j+w+1]*fx)*fy;
        clearance=Math.min(clearance,(z[i]+.63-hit)/d+dz);
        if(clearance<-.09)break;
      }
      const t=clamp(.5+clearance/.18);
      bytes[(k+channels)*size+i]=Math.round(63*t*t*(3-2*t))*4;
    }
  }
  const data=deflateSync(bytes,{level:9});
  return {triangles:mesh.length,bytes:bytes.length,packed:data.toString('base64')};
}
