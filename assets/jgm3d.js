/* JAZ Grand Marsa - 3D walk-through model (GCC). Site traced from the designer's master plan Rev 01; room from the Rev 04 room design. Indicative. */
(function(){
if(!window.THREE)return;
const T=THREE;
let R,S,C,box=null,mode='b',split=50,stop=-1,hero=false,anim=null,yaw=0,pitch=0,zoom=1,drag=null,t0=performance.now();
let LOW=false,PR=1,fN=0,fT=0,fL=0,qStep=0;let comp=null,gtao=null,sky=null,sun,sunDir=new T.Vector3(),animTex=[],fount=null,MAXA=8;
let pt=null,ptKey='',ptBusy=false,ptActive=false,ptEnv=null,ptLbl=null,lastMove=0,lastSig='',ptOn=false;
const B=new T.Group(),A=new T.Group(),K=new T.Group(); // before, after, common
const cam={p:new T.Vector3(),t:new T.Vector3()};
const ROOM=new T.Vector3(600,0,-600),STAFF=new T.Vector3(-420,0,-320);
// ---------- seeded random + noise ----------
let seed=20261128;const rnd=()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const sm=t=>t*t*(3-2*t);
function fbm(N,oct,base){const out=new Float32Array(N*N);let amp=1,tot=0;
 for(let o=0;o<oct;o++){const g=base<<o;const r=new Float32Array(g*g);for(let i=0;i<g*g;i++)r[i]=rnd();
  for(let y=0;y<N;y++){const fy=y/N*g,y0=fy|0,ty=sm(fy-y0),y1=(y0+1)%g;for(let x=0;x<N;x++){const fx=x/N*g,x0=fx|0,tx=sm(fx-x0),x1=(x0+1)%g;
   const a=r[y0*g+x0],b=r[y0*g+x1],c=r[y1*g+x0],d=r[y1*g+x1],u=a+(b-a)*tx,v=c+(d-c)*tx;out[y*N+x]+=amp*(u+(v-u)*ty)}}
  tot+=amp;amp*=.5}for(let i=0;i<N*N;i++)out[i]/=tot;return out}
function cnv(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c}
function tex(c,rep,lin){const t=new T.CanvasTexture(c);if(!lin)t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=MAXA;if(rep)t.repeat.set(rep[0],rep[1]);return t}
function hex(h){return[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)]}
function nrm(H,N,s){const c=cnv(N,N),x=c.getContext('2d'),d=x.createImageData(N,N);
 for(let y=0;y<N;y++)for(let i=0;i<N;i++){const l=H[y*N+(i+N-1)%N],r=H[y*N+(i+1)%N],u=H[((y+N-1)%N)*N+i],dn=H[((y+1)%N)*N+i];let nx=(l-r)*s,ny=(dn-u)*s,nz=1;const k=1/Math.hypot(nx,ny,nz);const p=(y*N+i)*4;d.data[p]=(nx*k*.5+.5)*255;d.data[p+1]=(ny*k*.5+.5)*255;d.data[p+2]=(nz*k*.5+.5)*255;d.data[p+3]=255}
 x.putImageData(d,0,0);return c}
function paint(H,N,cols,f){const c=cnv(N,N),x=c.getContext('2d'),d=x.createImageData(N,N),P=cols.map(hex);
 for(let i=0;i<N*N;i++){let v=f?f(H[i],i):H[i];v=Math.max(0,Math.min(.9999,v));const s=v*(P.length-1),k=s|0,t=s-k,a=P[k],b=P[k+1];const p=i*4;d.data[p]=a[0]+(b[0]-a[0])*t;d.data[p+1]=a[1]+(b[1]-a[1])*t;d.data[p+2]=a[2]+(b[2]-a[2])*t;d.data[p+3]=255}
 x.putImageData(d,0,0);return c}
// ---------- materials (procedural, physically based) ----------
const MAT={};
function M(o){return new T.MeshStandardMaterial(Object.assign({roughness:.85,metalness:0},o))}
function makeMaterials(){
 {const N=512,H=fbm(N,6,6);const c=paint(H,N,['#3b6124','#446c28','#4d772d','#567f33','#5f8838'],v=>(v-.25)*1.3);const x=c.getContext('2d');
  for(let i=0;i<9000;i++){const px=rnd()*N,py=rnd()*N,l=3+rnd()*6,a=-1.57+(rnd()-.5)*.9;x.strokeStyle=`hsla(${80+rnd()*30},${35+rnd()*25}%,${18+rnd()*30}%,.55)`;x.lineWidth=1;x.beginPath();x.moveTo(px,py);x.lineTo(px+Math.cos(a)*l,py+Math.sin(a)*l);x.stroke()}
  const H2=fbm(N,4,32);MAT.lawn=M({map:tex(c,[1/5,1/5]),normalMap:tex(nrm(H2,N,6),[1/5,1/5],1),normalScale:new T.Vector2(.8,.8),roughness:.97})}
 {const N=256,H=fbm(N,5,3);const c=paint(H,N,['#9a9a9a','#cfcfcf','#ffffff','#ffffff'],v=>(v-.2)*1.4);MAT.macro=tex(c,[1/160,1/160],1)}
 MAT.lawn.aoMap=MAT.macro;MAT.lawn.aoMapIntensity=1;
 {const N=512,c=cnv(N,N),x=c.getContext('2d'),Hs=new Float32Array(N*N).fill(1),g=fbm(N,5,8);const cols=['#d6c6a8','#cdbb9b','#dfd1b6','#c9b694','#d9cbb0'];
  x.fillStyle='#b9a888';x.fillRect(0,0,N,N);const tw=128,th=64;
  for(let r=0;r<N/th;r++)for(let k=-1;k<N/tw+1;k++){const ox=k*tw+(r%2?tw/2:0);x.fillStyle=cols[(rnd()*cols.length)|0];x.fillRect(ox+2,r*th+2,tw-4,th-4)}
  const d=x.getImageData(0,0,N,N);for(let i=0;i<N*N;i++){const v=(g[i]-.5)*38;d.data[i*4]+=v;d.data[i*4+1]+=v;d.data[i*4+2]+=v*.8}x.putImageData(d,0,0);
  for(let r=0;r<N/th;r++){for(let i=0;i<N;i++){Hs[(r*th)*N+i]=0;Hs[(r*th+1)*N+i]=0}for(let k=-1;k<N/tw+1;k++){const ox=((k*tw+(r%2?tw/2:0))%N+N)%N;for(let j=0;j<th;j++){Hs[(r*th+j)*N+ox]=0;Hs[(r*th+j)*N+(ox+1)%N]=0}}}
  for(let i=0;i<N*N;i++)Hs[i]+=g[i]*.15;MAT.pave=M({map:tex(c,[1/3,1/3]),normalMap:tex(nrm(Hs,N,2.5),[1/3,1/3],1),roughness:.85,aoMap:MAT.macro,aoMapIntensity:.5})}
 MAT.paveLight=MAT.pave.clone();MAT.paveLight.color=new T.Color('#e6dccb');
 {const N=512,c=cnv(N,N),x=c.getContext('2d'),Hd=new Float32Array(N*N),gr=fbm(N,5,4);const pw=32;
  const d=x.createImageData(N,N);for(let y=0;y<N;y++){const pl=(y/pw)|0,base=[[180,162,138],[188,171,148],[174,155,131],[192,176,154]][pl%4];const jo=(pl*137)%N;
   for(let i=0;i<N;i++){const p=(y*N+i)*4,yy=y%pw,gap=yy<2,joint=((i+jo)%256)<2;const gv=gr[y*N+((i>>2)%N)];const s=.82+.3*gv+.06*Math.sin((i+pl*40)*.08+gv*9);
    const k=gap||joint?.78:.95+.08*(s-.82);d.data[p]=base[0]*k;d.data[p+1]=base[1]*k;d.data[p+2]=base[2]*k;d.data[p+3]=255;Hd[y*N+i]=gap||joint?0:1}}x.putImageData(d,0,0);
  MAT.deck=M({map:tex(c,[1/2.2,1/2.2]),normalMap:tex(nrm(Hd,N,2),[1/2.2,1/2.2],1),roughness:.72})}
 {const N=512,H=fbm(N,6,4),W=fbm(N,3,2);const Hr=new Float32Array(N*N);for(let y=0;y<N;y++)for(let i=0;i<N;i++){const k=y*N+i;Hr[k]=.5+.5*Math.sin((y+W[k]*90)*.22)*.35+H[k]*.65}
  const c=paint(H,N,['#cfae80','#d8b98c','#e0c399','#e6cca5'],v=>(v-.2)*1.5);const x=c.getContext('2d');for(let i=0;i<2500;i++){x.fillStyle=`rgba(${100+rnd()*80},${80+rnd()*60},${50+rnd()*40},${.25+rnd()*.4})`;x.fillRect(rnd()*N,rnd()*N,1+rnd()*2,1+rnd()*2)}
  MAT.sand=M({map:tex(c,[1/9,1/9]),normalMap:tex(nrm(Hr,N,3),[1/9,1/9],1),roughness:1,aoMap:MAT.macro,aoMapIntensity:.8})}
 {const N=256,H=fbm(N,5,16);const c=paint(H,N,['#3c3b3a','#4a4846','#575551','#625f5a'],v=>(v-.2)*1.5);MAT.road=M({map:tex(c,[1/4,1/4]),roughness:.95})}
 {const N=256,H=fbm(N,6,4);const c=paint(H,N,['#7f7b74','#8f8a82','#a19b92','#b0aaa0'],v=>(v-.2)*1.5);const x=c.getContext('2d');for(let i=0;i<40;i++){x.fillStyle=`rgba(60,50,40,${rnd()*.15})`;x.fillRect(rnd()*N,rnd()*N,2+rnd()*4,20+rnd()*60)}
  MAT.conc=M({map:tex(c,[1/4,1/4]),roughness:.95})}
 {const N=512,c=cnv(N,N),x=c.getContext('2d');x.fillStyle='#24507f';x.fillRect(0,0,N,N);const s=N/40;for(let j=0;j<40;j++)for(let i=0;i<40;i++){const v=rnd();x.fillStyle=v<.6?'#2e5f94':v<.85?'#27568a':'#3a6fa6';x.fillRect(i*s+1,j*s+1,s-2,s-2)}MAT.mosaic=tex(c,[1/2,1/2])}
 {const N=256,H=new Float32Array(N*N);const waves=[];for(let k=0;k<14;k++){waves.push([((rnd()*8-4)|0)||1,(rnd()*8-4)|0,rnd()*6.28,1/(1+k*.3)])}
  for(let y=0;y<N;y++)for(let i=0;i<N;i++){let h=0;for(const w of waves)h+=Math.sin((w[0]*i+w[1]*y)/N*6.283+w[2])*w[3];H[y*N+i]=h}
  const n=nrm(H,N,.9);MAT.wN1=tex(n,[1/6,1/6],1);MAT.wN2=tex(n,[1/9,1/9],1);MAT.wN2.rotation=1.1;MAT.seaN=tex(n,[60,18],1);animTex.push([MAT.wN1,.012,.006],[MAT.wN2,-.007,.01],[MAT.seaN,.004,.008])}
 MAT.water=new T.MeshPhysicalMaterial({color:'#1f5698',roughness:.05,metalness:0,specularIntensity:.45,transmission:.15,ior:1.33,thickness:.6,attenuationColor:new T.Color('#0f3a75'),attenuationDistance:.7,normalMap:MAT.wN1,normalScale:new T.Vector2(.35,.35),clearcoat:.15,clearcoatNormalMap:MAT.wN2,clearcoatNormalScale:new T.Vector2(.25,.25),envMapIntensity:.4});
 {const c=cnv(4,256),x=c.getContext('2d'),g=x.createLinearGradient(0,0,0,256);g.addColorStop(1,'#08284f');g.addColorStop(.45,'#0c4580');g.addColorStop(.14,'#1679a8');g.addColorStop(.06,'#36b8c2');g.addColorStop(0,'#8fdcd2');x.fillStyle=g;x.fillRect(0,0,4,256);const t=tex(c);t.wrapS=t.wrapT=T.ClampToEdgeWrapping;
  MAT.sea=new T.MeshPhysicalMaterial({map:t,roughness:.08,metalness:0,normalMap:MAT.seaN,normalScale:new T.Vector2(.6,.6),clearcoat:.6,envMapIntensity:.75})}
 {const N=256,H=fbm(N,5,8);const c=paint(H,N,['#dccbb2','#e3d4bd','#e9dcc8'],v=>(v-.2)*1.5);MAT.plaster=M({map:tex(c,[1/3,1/3]),roughness:.9});MAT.plasterC=c}
 MAT.glass=new T.MeshStandardMaterial({color:'#cfe3ea',roughness:.04,metalness:.7,transparent:true,opacity:.22,envMapIntensity:1.4,depthWrite:false});
 MAT.white=M({color:'#f3f0ea',roughness:.6});MAT.terra=M({color:'#d6a882',roughness:.85});MAT.tile=M({color:'#a5603c',roughness:.75});MAT.sandst=M({color:'#e6d2b5',roughness:.8});MAT.iron=M({color:'#3a2a22',roughness:.6,metalness:.3});MAT.timber=M({color:'#7a5536',roughness:.7});MAT.steel=M({color:'#b9bcbf',metalness:.9,roughness:.25});MAT.dark=M({color:'#2a2a2a',roughness:.5});
 MAT.roof=(()=>{const N=256,H=fbm(N,4,24);return M({map:tex(paint(H,N,['#bb9675','#c6a281','#d0ad8e']),[1/4,1/4]),roughness:.95})})();
 MAT.oak=M({color:'#b88a5c',roughness:.6});MAT.oakD=M({color:'#5c3f2a',roughness:.6});MAT.blackM=M({color:'#1f1f1f',roughness:.5,metalness:.4});
 MAT.gravel=(()=>{const N=256,H=fbm(N,4,32);return M({map:tex(paint(H,N,['#a9a59e','#c2beb6','#d6d2ca']),[1/3,1/3]),roughness:1})})();
 MAT.leafTex=(()=>{const N=512,c=cnv(N,N),x=c.getContext('2d');for(let i=0;i<1400;i++){const px=N/2+(rnd()-.5)*N*.9*Math.sqrt(rnd()),py=N/2+(rnd()-.5)*N*.9*Math.sqrt(rnd());if(Math.hypot(px-N/2,py-N/2)>N*.46)continue;const l=10+rnd()*16;x.save();x.translate(px,py);x.rotate(rnd()*6.28);
  const shade=py/N;x.fillStyle=`hsl(${85+rnd()*35},${38+rnd()*25}%,${36-shade*16+rnd()*14}%)`;x.beginPath();x.ellipse(0,0,l,l*.42,0,0,6.28);x.fill();x.restore()}const t=tex(c);t.wrapS=t.wrapT=T.ClampToEdgeWrapping;return t})();
 MAT.leaf=M({map:MAT.leafTex,alphaTest:.5,side:T.DoubleSide,roughness:.8});
 MAT.leafD=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,map:MAT.leafTex,alphaTest:.5});
 MAT.frondTex=(()=>{const W=128,H=512,c=cnv(W,H),x=c.getContext('2d');x.strokeStyle='#6b6a2e';x.lineWidth=4;x.beginPath();x.moveTo(W/2,0);x.lineTo(W/2,H);x.stroke();
  for(let y=6;y<H-4;y+=5){const t=y/H,len=(W/2-4)*Math.sin(Math.PI*Math.min(1,t*1.15+.05))*(.85+rnd()*.15);for(const s of[-1,1]){x.strokeStyle=`hsl(${78+rnd()*22},${40+rnd()*20}%,${24+rnd()*16}%)`;x.lineWidth=3;x.beginPath();x.moveTo(W/2,y);x.quadraticCurveTo(W/2+s*len*.5,y+6,W/2+s*len,y+18+rnd()*6);x.stroke()}}
  const t=tex(c);t.wrapS=t.wrapT=T.ClampToEdgeWrapping;return t})();
 MAT.frond=M({map:MAT.frondTex,alphaTest:.45,side:T.DoubleSide,roughness:.75});
 MAT.frondD=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,map:MAT.frondTex,alphaTest:.45});
 MAT.bark=(()=>{const W=64,H=256,c=cnv(W,H),x=c.getContext('2d');x.fillStyle='#8a7258';x.fillRect(0,0,W,H);for(let y=0;y<H;y+=7){x.fillStyle=`rgba(60,45,30,${.35+rnd()*.3})`;x.fillRect(0,y,W,2+rnd()*2);x.fillStyle=`rgba(190,170,140,${.2+rnd()*.2})`;x.fillRect(0,y+3,W,1)}return M({map:tex(c,[1,3]),roughness:.95})})();
}
// ---------- geometry helpers ----------
function mesh(g,m,x,y,z,grp){const o=new T.Mesh(g,m);o.position.set(x||0,y||0,z||0);o.castShadow=o.receiveShadow=true;(grp||K).add(o);return o}
function inst(geo,mat,arr,grp,o){if(!arr.length)return;o=o||{};const im=new T.InstancedMesh(geo,mat,arr.length),m=new T.Matrix4(),q=new T.Quaternion(),e=new T.Euler(),s=new T.Vector3(),p=new T.Vector3();
 arr.forEach((a,i)=>{e.set(a[5]||0,a[3]||0,0,'YXZ');q.setFromEuler(e);const k=a[4]||1;s.set(k,a[6]||k,k);p.set(a[0],a[1],a[2]);m.compose(p,q,s);im.setMatrixAt(i,m)});
 im.castShadow=!o.noShadow;im.receiveShadow=true;if(o.depth)im.customDepthMaterial=o.depth;grp.add(im);return im}
function ellShape(cx,cz,rx,rz){const s=new T.Shape();s.absellipse(cx,-cz,rx,rz,0,Math.PI*2,false,0);return s}
function polyShape(pts){const s=new T.Shape();pts.forEach((p,i)=>i?s.lineTo(p[0],-p[1]):s.moveTo(p[0],-p[1]));return s}
function rectShape(x0,z0,x1,z1){return polyShape([[x0,z0],[x1,z0],[x1,z1],[x0,z1]])}
function sector(cx,cz,r1,r2,a0,a1){const pts=[],n=24;for(let i=0;i<=n;i++){const a=a0+(a1-a0)*i/n;pts.push([cx+Math.cos(a)*r2,cz+Math.sin(a)*r2])}for(let i=n;i>=0;i--){const a=a0+(a1-a0)*i/n;pts.push([cx+Math.cos(a)*r1,cz+Math.sin(a)*r1])}return polyShape(pts)}
function flat(shape,mat,y,grp){const m=new T.Mesh(new T.ShapeGeometry(shape,64),mat);m.rotation.x=-Math.PI/2;m.position.y=y;m.receiveShadow=true;(grp||K).add(m);return m}
function strip(x,z,len,wid,rot,mat,y,grp){const c=Math.cos(rot),n=Math.sin(rot),pts=[[-len/2,-wid/2],[len/2,-wid/2],[len/2,wid/2],[-len/2,wid/2]].map(p=>[x+p[0]*c+p[1]*n,z-p[0]*n+p[1]*c]);return flat(polyShape(pts),mat,y,grp)}
const inE=(x,z,e,p)=>Math.pow((x-e[0])/(e[2]+p),2)+Math.pow((z-e[1])/(e[3]+p),2)<1;
const inAny=(x,z,L,p)=>L.some(e=>inE(x,z,e,p));
function sign(txt,bg,fg,w,h){const c=cnv(512,128),x=c.getContext('2d');x.fillStyle=bg;x.fillRect(0,0,512,128);x.fillStyle=fg;x.font='bold 56px Helvetica,Arial,sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillText(txt,256,66);return new T.Mesh(new T.PlaneGeometry(w,h),M({map:tex(c),roughness:.6}))}
function RoundedBox(w,h,d){const r=Math.min(w,h,d)*.25,s=new T.Shape(),x=w/2-r,y=h/2-r;s.absarc(x,y,r,0,Math.PI/2);s.absarc(-x,y,r,Math.PI/2,Math.PI);s.absarc(-x,-y,r,Math.PI,Math.PI*1.5);s.absarc(x,-y,r,Math.PI*1.5,Math.PI*2);
 const g=new T.ExtrudeGeometry(s,{depth:Math.max(.001,d-2*r),bevelEnabled:true,bevelThickness:r,bevelSize:r*.98,bevelSegments:3,curveSegments:4});g.translate(0,0,-(d-2*r)/2);g.computeVertexNormals();return g}
// ---------- vegetation (instanced, alpha foliage) ----------
const VEG={treeA:[],treeK:[],palmA:[],palmK:[],bushA:[]};
function tree(x,z,k,grp){(grp===K?VEG.treeK:VEG.treeA).push([x,0,z,rnd()*6.28,k])}
function palm(x,z,s,grp){(grp===K?VEG.palmK:VEG.palmA).push([x,0,z,rnd()*6.28,s||1])}
function buildVeg(){
 const BGU=T.BGU;
 const cards=[];for(let i=0;i<14;i++){const g=new T.PlaneGeometry(2.6,2.6);g.rotateX(rnd()*3.14);g.rotateY(rnd()*3.14);const a=rnd()*6.28,r=rnd()*1.2;g.translate(Math.cos(a)*r,3.4+(rnd()-.5)*1.4,Math.sin(a)*r);cards.push(g)}
 const canopy=BGU.mergeGeometries(cards);const core=new T.IcosahedronGeometry(1.5,1);core.scale(1.1,.8,1.1);core.translate(0,3.4,0);
 const trunk=new T.CylinderGeometry(.13,.22,3,7);trunk.translate(0,1.5,0);
 const coreM=M({color:'#2e4a20',roughness:.9});
 [[VEG.treeA,A],[VEG.treeK,K]].forEach(([L,g])=>{inst(trunk,MAT.bark,L,g);inst(canopy,MAT.leaf,L,g,{depth:MAT.leafD});inst(core,coreM,L,g)});
 const variants=[[7,.5],[8.5,1.1],[6,-.8]],bootM=M({color:'#6f6a3a'});
 variants.forEach((v,vi)=>{const H=v[0],lean=v[1];const tg=new T.CylinderGeometry(.2,.3,H,8,12,false);tg.translate(0,H/2,0);const p=tg.attributes.position;for(let i=0;i<p.count;i++){const y=p.getY(i);p.setX(i,p.getX(i)+lean*Math.pow(y/H,2))}tg.computeVertexNormals();
  const fr=[];for(let i=0;i<16;i++){const g=new T.PlaneGeometry(4.2,1.3,12,1);g.translate(2.1,0,0);const q=g.attributes.position;for(let j=0;j<q.count;j++){const x=q.getX(j),zz=q.getY(j);q.setXYZ(j,x,.55*x-.17*x*x-Math.abs(zz)*.25,zz)}
   const u=g.attributes.uv;for(let j=0;j<u.count;j++){const a=u.getX(j),b=u.getY(j);u.setXY(j,b,a)}
   g.computeVertexNormals();const up=i<6?.35:i<11?0:-.35;g.rotateZ(up+(rnd()-.5)*.2);g.rotateY(i/16*6.28+rnd()*.3);g.translate(lean,H,0);fr.push(g)}
  const crown=BGU.mergeGeometries(fr);const boot=new T.SphereGeometry(.45,10,8);boot.translate(lean,H-.1,0);
  [[VEG.palmA,A],[VEG.palmK,K]].forEach(([L,g])=>{const sub=L.filter((_,i)=>i%3===vi);inst(tg,MAT.bark,sub,g);inst(crown,MAT.frond,sub,g,{depth:MAT.frondD});inst(boot,bootM,sub,g)})});
 const sh=[];for(let i=0;i<6;i++){const g=new T.PlaneGeometry(1.6,1.2);g.rotateY(i/6*3.14);g.translate(0,.6,0);sh.push(g)}
 inst(BGU.mergeGeometries(sh),MAT.leaf,VEG.bushA,A,{depth:MAT.leafD});
}
// ---------- umbrellas + loungers (instanced) ----------
const FUR={umb:[],lou:[]};
function umbrella(x,z,grp,r){r=r||0;FUR.umb.push([x,0,z,r]);const a=r+.4;FUR.lou.push([x+Math.cos(a)*1,0,z-Math.sin(a)*1,a+1.57]);FUR.lou.push([x+Math.cos(a+3.14)*1,0,z-Math.sin(a+3.14)*1,a+1.57])}
function buildFur(){
 const BGU=T.BGU;const pole=new T.CylinderGeometry(.04,.04,2.5,6);pole.translate(0,1.25,0);
 const can=new T.ConeGeometry(1.55,.42,4,1,true);can.rotateY(Math.PI/4);can.translate(0,2.55,0);const fin=new T.SphereGeometry(.06,6,4);fin.translate(0,2.82,0);
 inst(BGU.mergeGeometries([pole,fin]),MAT.timber,FUR.umb,A,{noShadow:true});inst(can,M({color:'#2f4a35',side:T.DoubleSide,roughness:.95}),FUR.umb,A);
 const seat=new T.BoxGeometry(.62,.08,1.25);seat.translate(0,.36,.25);const back=new T.BoxGeometry(.62,.08,.7);back.rotateX(-.75);back.translate(0,.58,-.55);
 const frame=new T.BoxGeometry(.66,.06,1.95);frame.translate(0,.28,0);const legs=[];[[-.3,-.85],[.3,-.85],[-.3,.85],[.3,.85]].forEach(c=>{const l=new T.BoxGeometry(.05,.28,.05);l.translate(c[0],.14,c[1]);legs.push(l)});
 inst(BGU.mergeGeometries([frame,...legs]),M({color:'#b88a5c',roughness:.55}),FUR.lou,A);inst(BGU.mergeGeometries([seat,back]),M({color:'#b4643f',roughness:.85}),FUR.lou,A);
}
// ---------- facades: plaster, framed glass reflecting the sky, balconies as geometry ----------
const FAC={};
function facMat(cols,floors,fin){const k=cols+'_'+floors+'_'+fin;if(FAC[k])return FAC[k];
 const W=1024,Hh=512,c=cnv(W,Hh),x=c.getContext('2d'),r=cnv(W,Hh),y=r.getContext('2d');
 if(fin){x.fillStyle='#d6a882';x.fillRect(0,0,W,Hh);for(let i=0;i<2500;i++){x.fillStyle=`rgba(${rnd()<.5?90:230},${rnd()<.5?50:150},30,${rnd()*.05})`;x.fillRect(rnd()*W,rnd()*Hh,4+rnd()*14,4+rnd()*14)}}else{x.fillStyle='#8f8a82';x.fillRect(0,0,W,Hh);for(let i=0;i<900;i++){x.fillStyle=`rgba(50,45,40,${rnd()*.12})`;x.fillRect(rnd()*W,rnd()*Hh,3+rnd()*8,3+rnd()*8)}}
 y.fillStyle='rgb(0,235,0)';y.fillRect(0,0,W,Hh);
 const fh=Hh/floors,cw=W/cols;
 for(let f=0;f<floors;f++)for(let cI=0;cI<cols;cI++){const X=cI*cw+cw*.12,Y=f*fh+fh*.1,Ww=cw*.76,H=fh*.78;
  if(fin&&f===floors-1){const ax=cI*cw+cw*.08,aw=cw*.84,top=f*fh+fh*.14,bot=(f+1)*fh;x.fillStyle='#e3cdb0';x.fillRect(cI*cw,top-6,cw*.08,bot-top+6);x.fillRect(cI*cw+cw*.92,top-6,cw*.08,bot-top+6);x.beginPath();x.moveTo(ax,bot);x.lineTo(ax,top+aw*.35);x.quadraticCurveTo(ax+aw/2,top-aw*.12,ax+aw,top+aw*.35);x.lineTo(ax+aw,bot);x.closePath();x.fillStyle='#e8d5ba';x.fill();x.save();x.translate(ax+aw/2,0);x.scale(.9,1);x.translate(-(ax+aw/2),0);x.beginPath();x.moveTo(ax,bot);x.lineTo(ax,top+aw*.4);x.quadraticCurveTo(ax+aw/2,top,ax+aw,top+aw*.4);x.lineTo(ax+aw,bot);x.closePath();x.fillStyle='#7a4022';x.fill();x.restore();const gx=ax+aw*.22,gw=aw*.56,gy=top+aw*.42;const g2=x.createLinearGradient(0,gy,0,bot);g2.addColorStop(0,'#23262a');g2.addColorStop(1,'#3b4146');x.fillStyle=g2;x.fillRect(gx,gy,gw,bot-gy-4);x.fillStyle='#3a2a22';x.fillRect(gx+gw/2-2,gy,4,bot-gy-4);y.fillStyle='rgb(0,18,200)';y.fillRect(gx,gy,gw,bot-gy-4);continue}
  if(fin){const g=x.createLinearGradient(0,Y,0,Y+H);g.addColorStop(0,'#3e2a1e');g.addColorStop(.35,'#5a3e2c');g.addColorStop(1,'#6e4c36');x.fillStyle=g;x.fillRect(X,Y,Ww,H);
   const dx=X+Ww*.22,dw=Ww*.56,dy=Y+H*.2,dh=H*.8;const g2=x.createLinearGradient(0,dy,0,dy+dh);g2.addColorStop(0,'#23262a');g2.addColorStop(1,'#3b4146');x.fillStyle=g2;x.fillRect(dx,dy,dw,dh);
   x.fillStyle='#d8d2c6';x.fillRect(dx+dw/2-2,dy,4,dh);x.fillRect(dx,dy,3,dh);x.fillRect(dx+dw-3,dy,3,dh);x.fillRect(dx,dy,dw,3);
   y.fillStyle='rgb(0,40,160)';y.fillRect(dx,dy,dw,dh)}
  else{x.fillStyle=rnd()<.85?'#1b1b1b':'#4a3f35';x.fillRect(X,Y,Ww,H)}}
 x.fillStyle=fin?'#e4c3a2':'#7e7a73';x.fillRect(0,0,W,8);for(let f=1;f<floors;f++)x.fillRect(0,f*fh-3,W,6);
 const map=tex(c);map.wrapS=map.wrapT=T.ClampToEdgeWrapping;const rm=tex(r,null,1);rm.wrapS=rm.wrapT=T.ClampToEdgeWrapping;
 return FAC[k]=fin?M({map,roughnessMap:rm,metalnessMap:rm,roughness:1,metalness:.55}):M({map,roughness:.95})}
const BAL={a:[],b:[],r:[],eq:[],pier:[],arch:[],col:[],cap:[],oa:[],or:[],oe:[]};
function block(w,d,h,x,z,rot,floors){const cw=Math.max(2,Math.round(w/3.8)),cd=Math.max(2,Math.round(d/3.8));
 const ma=[facMat(cd,floors,1),facMat(cd,floors,1),MAT.roof,MAT.roof,facMat(cw,floors,1),facMat(cw,floors,1)];
 const mb=[facMat(cd,floors,0),facMat(cd,floors,0),MAT.conc,MAT.conc,facMat(cw,floors,0),facMat(cw,floors,0)];const g=new T.BoxGeometry(w,h,d);const a=mesh(g,ma,x,h/2,z,K);a.rotation.y=rot;
 // sloped clay-tile eave around a flat service roof
 {const rg=new T.BoxGeometry(w+.5,.34,d+.5),q=rg.attributes.position;for(let i=0;i<q.count;i++)if(q.getY(i)>0){q.setX(i,q.getX(i)-Math.sign(q.getX(i))*.45);q.setZ(i,q.getZ(i)-Math.sign(q.getZ(i))*.45)}rg.computeVertexNormals();
  const p=mesh(rg,MAT.tile,x,h+.17,z,K);p.rotation.y=rot;const pi=mesh(new T.BoxGeometry(w-.5,.24,d-.5),MAT.roof,x,h+.36,z,K);pi.rotation.y=rot;
  const fa=mesh(new T.BoxGeometry(w+1.06,.16,d+1.06),MAT.sandst,x,h-.04,z,K);fa.rotation.y=rot}
 const c=Math.cos(rot),s=Math.sin(rot),bw=w/cw,fh=h/floors;
 const P=(lx,lz)=>[x+lx*c+lz*s,z-lx*s+lz*c];
 for(const side of[-1,1]){
  for(let i=0;i<=cw;i++){const lx=-w/2+bw*i;let q=P(lx,side*(d/2+.5));BAL.pier.push([q[0],h/2,q[1],rot,1,0,h]);
   q=P(lx,side*(d/2+1.36));BAL.col.push([q[0],1.1,q[1],rot]);BAL.cap.push([q[0],2.25,q[1],rot])}
  for(let f=0;f<floors;f++)for(let i=0;i<cw;i++){const lx=-w/2+bw*(i+.5),q=P(lx,side*(d/2+.7)),wx=q[0],wz=q[1],yy=f*fh;
   if(f>0){BAL.a.push([wx,yy+.09,wz,rot]);BAL.oa.push([wx,yy+.09,wz,rot]);const r=P(lx,side*(d/2+1.38));BAL.r.push([r[0],yy+.68,r[1],rot]);BAL.or.push([r[0],yy+.68,r[1],rot])}
   else{BAL.a.push([wx,.06,wz,rot]);BAL.oa.push([wx,.06,wz,rot]);const r=P(lx,side*(d/2+1.36));BAL.arch.push([r[0],0,r[1],rot,bw/3.8,0,fh/3.5])}}}
 const ne=Math.max(2,cw>>1);for(let i=0;i<ne;i++){const lx=-w/4+i*(w/2)/(ne-1),lz=(i%2?.15:-.15)*d;BAL.eq.push([x+lx*c+lz*s,h+1.34,z-lx*s+lz*c,rot]);const ox=-w/3+i*(w/1.5)/(ne-1),oz=(i%2?.25:-.25)*d;BAL.oe.push([x+ox*c+oz*s,h+1.1,z-ox*s+oz*c,rot])}}
function buildBalconies(){inst(new T.BoxGeometry(3.4,.18,1.4),MAT.terra,BAL.a,K);
 inst(new T.BoxGeometry(.26,1,1.0),MAT.terra,BAL.pier,K);
 {const sh=new T.Shape();sh.moveTo(-1.9,0);sh.lineTo(1.9,0);sh.lineTo(1.9,3.5);sh.lineTo(-1.9,3.5);sh.closePath();
  const ho=new T.Path();ho.moveTo(-1.6,0);ho.lineTo(-1.6,2.25);ho.quadraticCurveTo(0,3.55,1.6,2.25);ho.lineTo(1.6,0);ho.closePath();sh.holes.push(ho);
  const ag=new T.ExtrudeGeometry(sh,{depth:.22,bevelEnabled:false,curveSegments:14});ag.translate(0,0,-.11);inst(ag,MAT.terra,BAL.arch,K)}
 inst(new T.BoxGeometry(.56,2.2,.3),MAT.sandst,BAL.col,K);inst(new T.BoxGeometry(.66,.1,.38),MAT.sandst,BAL.cap,K);
 // solid parapets with small square openings, sandstone coping
 {const pc=cnv(256,64),px=pc.getContext('2d');px.fillStyle='#dd8c4a';px.fillRect(0,0,256,64);px.fillStyle='#5a2d16';for(let i=0;i<5;i++)px.fillRect(28+i*45,22,20,20);
  const pt=tex(pc);pt.wrapS=pt.wrapT=T.ClampToEdgeWrapping;const pm=M({map:pt,roughness:.85});
  inst(new T.BoxGeometry(3.4,1.0,.14),[MAT.terra,MAT.terra,MAT.terra,MAT.terra,pm,pm],BAL.r.map(a=>[a[0],a[1]-.15,a[2],a[3]]),K)}
 inst(new T.BoxGeometry(3.46,.09,.22),MAT.sandst,BAL.r.map(a=>[a[0],a[1]+.38,a[2],a[3]]),K);}
// ---- master plan Rev 01, traced (1 px of the plan = 0.2 m; x east, z south) ----
const DECK=[[-65.5,-6.5,22.5,21.5],[-15,-3,29,24],[-43,-6,8,14]];
const WATER=[[-67,-7.5,14.8,11.5],[-16.5,-8.5,23.5,16.5],[-45,-6,9,8]];
const ISLE=[[-32,-2,6,5],[-49,-17,3,3],[-47,1,2.5,2.5],[-15,4,3,3]];
const LOOP=[[-66,-11.5,35,28.5],[-12,-11.5,32,36.5]];
const PZ=[49.6,-7.6];
const BLK=[[-104,-49,36,18,.55],[-66,-57,36,18,.6],[-34,-60,20,18,.6],[-5,-63,20,18,.6],[22,-60,20,18,.6],[50,-61,20,18,.6],[77,-60,20,18,.6],
 [-92,30,50,20,-.6],[-46,34,38,18,-.6],[-12,39,20,18,-.6],[16,37,20,18,-.6],[43,36,20,18,-.6],[70,34,20,18,-.6],[97,35,20,18,-.6],[-135,-8,18,50,0]];
function build(){
 makeMaterials();
 const gr=new T.Mesh(new T.PlaneGeometry(6000,6000),MAT.sand);gr.rotation.x=-Math.PI/2;gr.receiveShadow=true;K.add(gr);
 const sea=new T.Mesh(new T.PlaneGeometry(6000,1400),MAT.sea);sea.rotation.x=-Math.PI/2;sea.position.set(0,.05,826);K.add(sea);
 strip(0,121,6000,10,0,M({color:'#e4cfa8',roughness:1}),.03,K);strip(0,125.5,6000,2,0,M({color:'#b39a74',roughness:.4}),.035,K);
 const mtn=M({color:'#a88a68',roughness:1,flatShading:true});for(let i=0;i<34;i++){const a=Math.PI*.95+i/34*Math.PI*1.1,r=1500+rnd()*500;const m=mesh(new T.DodecahedronGeometry(1,1),mtn,Math.cos(a)*r,0,Math.sin(a)*r*.9-200,K);m.scale.set(180+rnd()*200,60+rnd()*160,140+rnd()*160);m.rotation.y=rnd()*6;m.castShadow=false}
 strip(0,-102,360,9,0,MAT.road,.04,K);strip(178,-10,9,190,0,MAT.road,.04,K);strip(-165,-10,9,190,0,MAT.road,.04,K);
 const lawn=MAT.lawn,path=MAT.pave;
 flat(rectShape(-150,-80,152,80),lawn,.04,A);
 [[0,-77,302,2.6,0],[0,68,302,2.6,0]].forEach(p=>strip(p[0],p[1],p[2],p[3],p[4],path,.05,A));strip(-146,-4,2.6,146,0,path,.05,A);strip(118,-59,2.6,40,0,path,.05,A);strip(128,37,2.6,62,0,path,.05,A);
 [-85,-50,-19.5,8.5,36,63.5].forEach(x=>strip(x,-63,30,2,-1.0,path,.05,A));[-69,-29,2,29.5,56.5,83.5].forEach(x=>strip(x,46,44,2,1.0,path,.05,A));strip(-120,-8,30,2.4,0,path,.05,A);
 LOOP.forEach(e=>flat(ellShape(e[0],e[1],e[2],e[3]),path,.05,A));LOOP.forEach(e=>flat(ellShape(e[0],e[1],e[2]-2.4,e[3]-2.4),lawn,.055,A));
 // 07 water feature & main piazza
 flat(ellShape(PZ[0],PZ[1],41.2,41.2),path,.045,A);
 for(let i=0;i<8;i++){const a0=i*Math.PI/4+.06,a1=(i+1)*Math.PI/4-.06;flat(sector(PZ[0],PZ[1],18.5,38.8,a0,a1),lawn,.052,A)}
 flat(ellShape(PZ[0],PZ[1],16.5,16.5),MAT.paveLight,.06,A);flat(ellShape(PZ[0],PZ[1],8,8),lawn,.065,A);
 flat(ellShape(PZ[0],PZ[1],4.6,4.6),M({map:MAT.mosaic,color:'#6fc3cf'}),.09,A);flat(ellShape(PZ[0],PZ[1],4.6,4.6),MAT.water,.4,A);
 mesh(new T.CylinderGeometry(4.95,4.95,.55,48,1,true),MAT.paveLight,PZ[0],.27,PZ[1],A);mesh(new T.TorusGeometry(4.95,.18,6,48),MAT.paveLight,PZ[0],.55,PZ[1],A).rotation.x=Math.PI/2;
 {const st=M({color:'#d9cdb8',roughness:.55}),foam=M({color:'#ffffff',transparent:true,opacity:.55,roughness:.15,depthWrite:false}),X=PZ[0],Z=PZ[1];
  mesh(new T.CylinderGeometry(.55,.9,1.5,24),st,X,1.0,Z,A);mesh(new T.CylinderGeometry(2.3,.5,.45,32),st,X,1.95,Z,A);const w1=mesh(new T.CylinderGeometry(2.15,2.15,.04,32),MAT.water,X,2.17,Z,A);w1.castShadow=false;
  mesh(new T.CylinderGeometry(.3,.45,1.1,20),st,X,2.7,Z,A);mesh(new T.CylinderGeometry(1.15,.3,.32,28),st,X,3.4,Z,A);mesh(new T.SphereGeometry(.28,16,12),st,X,3.75,Z,A);
  fount=new T.Group();A.add(fount);const add=(g,x,y,z)=>{const o=new T.Mesh(g,foam);o.position.set(x,y,z);o.castShadow=false;fount.add(o);return o};
  add(new T.CylinderGeometry(1.17,1.2,1.25,28,1,true),X,2.8,Z);add(new T.CylinderGeometry(2.32,2.36,1.75,36,1,true),X,1.3,Z);add(new T.CylinderGeometry(.05,.16,1.5,8),X,4.6,Z);
  for(let i=0;i<12;i++){const a=i*Math.PI/6,pts=[];for(let k=0;k<=10;k++){const t=k/10,r=3.9-t*2.0;pts.push(new T.Vector3(X+Math.cos(a)*r,.45+Math.sin(t*Math.PI)*1.5+t*1.6,Z+Math.sin(a)*r))}add(new T.TubeGeometry(new T.CatmullRomCurve3(pts),14,.035,5),0,0,0)}}
 // cascades on the pool edge (west of 01, south of the main basin): three stone weirs with falling water
 {const st=M({map:MAT.paveLight.map,color:'#cfc3ae',roughness:.5}),foam=M({color:'#ffffff',transparent:true,opacity:.6,roughness:.12,depthWrite:false});
  const band=(e,k0,k1,a0,a1)=>{const pts=[],n=28;for(let i=0;i<=n;i++){const a=a0+(a1-a0)*i/n;pts.push([e[0]+Math.cos(a)*e[2]*k1,e[1]+Math.sin(a)*e[3]*k1])}for(let i=n;i>=0;i--){const a=a0+(a1-a0)*i/n;pts.push([e[0]+Math.cos(a)*e[2]*k0,e[1]+Math.sin(a)*e[3]*k0])}return polyShape(pts)};
  const ext=(sh,mat,y,h,sh2)=>{const m=new T.Mesh(new T.ExtrudeGeometry(sh,{depth:h,bevelEnabled:false,curveSegments:24}),mat);m.rotation.x=-Math.PI/2;m.position.y=y;m.castShadow=sh2;m.receiveShadow=true;A.add(m);return m};
  [[WATER[0],Math.PI-.42,Math.PI+.42],[WATER[1],Math.PI/2-.2,Math.PI/2+.62]].forEach(c=>{const e=c[0];
   [[.90,1.03,1.25],[.80,.90,.85],[.71,.80,.48]].forEach((t,i)=>{ext(band(e,t[0],t[1],c[1],c[2]),st,.1,t[2],true);ext(band(e,t[0]+.012,t[1],c[1]+.02,c[2]-.02),MAT.water,.1+t[2],.03,false);
    ext(band(e,t[0]-.012,t[0]+.004,c[1]+.03,c[2]-.03),foam,.14,t[2]-.02,false)});
   ext(band(e,.62,.70,c[1]+.02,c[2]-.02),foam,.145,.02,false)})}
 // 01 main pool: teak deck, stone coping, mosaic basin with depth, clear water
 const coping=MAT.paveLight;
 DECK.forEach(e=>flat(ellShape(e[0],e[1],e[2],e[3]),MAT.deck,.09,A));WATER.forEach(e=>flat(ellShape(e[0],e[1],e[2]+.8,e[3]+.8),coping,.1,A));
 const depthCols=['#cdeef1','#9edbe3','#79cad8','#5ab8cc'];WATER.forEach(e=>depthCols.forEach((col,k)=>{const rx=e[2]-k*2.6,rz=e[3]-k*2.6;if(rx>1&&rz>1)flat(ellShape(e[0],e[1],rx,rz),M({map:MAT.mosaic,color:col,roughness:.4}),.102+k*.002,A)}));
 WATER.forEach(e=>flat(ellShape(e[0],e[1],e[2],e[3]),MAT.water,.14,A));
 ISLE.forEach(e=>{flat(ellShape(e[0],e[1],e[2]+.6,e[3]+.6),coping,.15,A);flat(ellShape(e[0],e[1],e[2],e[3]),lawn,.16,A);for(let i=0;i<6;i++)VEG.bushA.push([e[0]+(rnd()-.5)*e[2],.1,e[1]+(rnd()-.5)*e[3],rnd()*6,.8+rnd()*.5])});
 {// stone footbridge from the north deck to the island across the waist between the lobes (Studio Five)
  const x0=-35,z0=-6,x1=-39.3,z1=-13.6,dx=x1-x0,dz=z1-z0,L=Math.hypot(dx,dz)+.6,ry=Math.atan2(-dz,dx),cx=(x0+x1)/2,cz=(z0+z1)/2;
  const b=mesh(new T.BoxGeometry(L,.32,3),MAT.paveLight,cx,.3,cz,A);b.rotation.y=ry;
  [-1.38,1.38].forEach(o=>{const ox=Math.sin(ry)*o,oz=Math.cos(ry)*o;const pa=mesh(new T.BoxGeometry(L,.55,.24),MAT.sandst,cx+ox,.73,cz+oz,A);pa.rotation.y=ry;const cp=mesh(new T.BoxGeometry(L+.04,.06,.32),MAT.paveLight,cx+ox,1.03,cz+oz,A);cp.rotation.y=ry})}
 // 02 kids' pool
 flat(ellShape(1,-12.4,5.8,5.8),coping,.15,A);flat(ellShape(1,-12.4,5,5),M({map:MAT.mosaic,color:'#d5f3f5'}),.155,A);flat(ellShape(1,-12.4,5,5),MAT.water,.2,A);
 mesh(new T.CylinderGeometry(5.4,5.4,.3,48,1,true),coping,1,.15,-12.4,A);
 mesh(new T.CylinderGeometry(4,4,.16,24,1,false,Math.PI*.8,Math.PI*.55),coping,-78,.14,-7,A);mesh(new T.CylinderGeometry(4,4,.16,24,1,false,-Math.PI*.2,Math.PI*.5),coping,-30,.14,12,A);
 // before: existing pool shell, rebar, rubble
 DECK.forEach(e=>flat(ellShape(e[0],e[1],e[2],e[3]),MAT.conc,.07,B));WATER.forEach(e=>flat(ellShape(e[0],e[1],e[2]+.9,e[3]+.9),M({color:'#a39c90'}),.08,B));
 WATER.forEach(e=>flat(ellShape(e[0],e[1],e[2],e[3]),M({color:'#6f6a62'}),.09,B));WATER.forEach(e=>flat(ellShape(e[0],e[1],e[2]-2,e[3]-2),M({color:'#57534d'}),.1,B));
 const rb=M({color:'#5a3b2a',roughness:.6,metalness:.4}),rbar=[];for(let i=0;i<160;i++){const e=WATER[i%2],a=rnd()*Math.PI*2;rbar.push([e[0]+Math.cos(a)*(e[2]+.5),.6,e[1]+Math.sin(a)*(e[3]+.5)])}inst(new T.CylinderGeometry(.03,.03,1.2,4),rb,rbar,B);
 const rub=[];for(let i=0;i<120;i++)rub.push([(rnd()-.5)*240,.2,(rnd()-.5)*130,rnd()*3,.7+rnd()]);inst(new T.DodecahedronGeometry(.5,0),MAT.conc,rub,B);
 // sun shelves: shallow ledges at the pool corners with chaise longues standing in ankle-deep water
 {const shelf=M({color:'#e4f4f1',roughness:.8});
  [[0,2.36],[0,3.93],[0,1.57],[1,.79],[1,5.5],[1,4.71]].forEach(q=>{const e=WATER[q[0]],a=q[1],px=e[0]+Math.cos(a)*e[2]*.84,pz=e[1]+Math.sin(a)*e[3]*.84;
   flat(ellShape(px,pz,3.4,2.6),shelf,.125,A);const dx=e[0]-px,dz=e[1]-pz,r=Math.atan2(dx,dz),tx=Math.cos(r),tz=-Math.sin(r);
   [-1.15,0,1.15].forEach(o=>FUR.lou.push([px+tx*o,0,pz+tz*o,r]))})}
 // dense umbrellas + loungers on the deck, as drawn
 // one spaced row along the water's edge, as in Studio Five's renders (not a full grid)
 {const pts=[];for(let x=-90;x<16;x+=1)for(let z=-30;z<24;z+=1){if(inAny(x,z,DECK,-1.6)&&!inAny(x,z,WATER,2.6)&&inAny(x,z,WATER,4.2)&&!inAny(x,z,ISLE,2))pts.push([x,z])}
  const kept=[];for(const q of pts)if(kept.every(k=>Math.hypot(k[0]-q[0],k[1]-q[1])>7.5))kept.push(q);kept.forEach(q=>umbrella(q[0],q[1],A,rnd()*6))}
 // 03 kids' water games: splash pad on its own paved circle, sun-lounger sets either side
 flat(ellShape(-4,-33.6,8,8),MAT.paveLight,.07,A);
 {const c=cnv(512,512),x=c.getContext('2d');x.fillStyle='#8fc3dd';x.fillRect(0,0,512,512);const cols=['#b6dbea','#f3d98b','#a8d5b5','#f2b38f','#7fb2cf'];for(let i=0;i<9;i++){x.strokeStyle=cols[i%5];x.lineWidth=26;x.beginPath();x.arc(256,256,20+i*26,i,i+2.5);x.stroke()}
  const t=tex(c);t.wrapS=t.wrapT=T.ClampToEdgeWrapping;t.repeat.set(1/11.2,1/11.2);t.offset.set(.5+4/11.2,.5-33.6/11.2);flat(ellShape(-4,-33.6,5.6,5.6),M({map:t,roughness:.9}),.08,A)}
 [[0,0,'#f2b38f',2.6],[2.2,1.5,'#f3d98b',1.8],[-2.3,1.3,'#9ccbe0',2],[1.4,-2.2,'#7bc24b',1.6],[-1.8,-2,'#f2c14e',2.2]].forEach(p=>{const X=-4+p[0],Z=-33.6+p[1];mesh(new T.CylinderGeometry(.12,.15,p[3],10),M({color:p[2],roughness:.4}),X,p[3]/2,Z,A);mesh(new T.SphereGeometry(.75,16,8,0,6.28,0,1.4),M({color:p[2],roughness:.4,side:T.DoubleSide}),X,p[3],Z,A);
  const sp=mesh(new T.ConeGeometry(.7,p[3]*.9,12,1,true),M({color:'#ffffff',transparent:true,opacity:.28,side:T.DoubleSide}),X,p[3]*.45,Z,A);sp.castShadow=false});
 [[-1,.6,'#5fb6d9'],[1,-.4,'#ef7b45']].forEach(a=>{const t=mesh(new T.TorusGeometry(1.4,.1,8,24,Math.PI),M({color:a[2],roughness:.4}),-4+a[0]*3.8,0,-33.6+a[1]*3.5,A);t.rotation.y=a[0]*.8});
 mesh(new T.BoxGeometry(.15,3.4,.15),MAT.white,-4,1.7,-37.2,A);mesh(new T.CylinderGeometry(.55,.35,.6,14,1,true),M({color:'#f2c14e',side:T.DoubleSide}),-4,3.3,-37.2,A);
 for(let i=0;i<3;i++){umbrella(-15.5,-36.5+i*3.4,A,1.57);umbrella(7.5,-36.5+i*3.4,A,1.57)}
 {const X=PZ[0],Z=PZ[1],bs=[],bb=[],bl=[],ct=[],cl=[],cc=[],cb=[];
  for(let i=0;i<8;i++){const a=i*Math.PI/4+Math.PI/8,r=11.6,bx=X+Math.cos(a)*r,bz=Z+Math.sin(a)*r,ry=-a+Math.PI/2;bs.push([bx,.46,bz,ry]);bb.push([bx+Math.cos(a)*.3,.78,bz+Math.sin(a)*.3,ry]);bl.push([bx,.22,bz,ry])}
  for(let i=0;i<8;i++){const a=i*Math.PI/4,r=14.6,tx=X+Math.cos(a)*r,tz=Z+Math.sin(a)*r;ct.push([tx,.74,tz,0]);cl.push([tx,.37,tz,0]);for(let k=0;k<3;k++){const b=a+2.1*(k-1),qx=tx+Math.cos(b)*.95,qz=tz+Math.sin(b)*.95;cc.push([qx,.45,qz,-b]);cb.push([qx+Math.cos(b)*.2,.72,qz+Math.sin(b)*.2,-b+Math.PI/2])}
   FUR.umb.push([tx,0,tz,0])}
  inst(new T.BoxGeometry(2.6,.08,.55),MAT.timber,bs,A);inst(new T.BoxGeometry(2.6,.5,.07),MAT.timber,bb,A);inst(new T.BoxGeometry(2.3,.44,.4),MAT.sandst,bl,A);
  inst(new T.CylinderGeometry(.5,.5,.05,20),M({color:'#efe8dc',roughness:.5}),ct,A);inst(new T.CylinderGeometry(.05,.07,.72,8),MAT.dark,cl,A);
  inst(new T.BoxGeometry(.46,.07,.46),M({color:'#c9b08c'}),cc,A);inst(new T.BoxGeometry(.46,.5,.05),M({color:'#c9b08c'}),cb,A)}
 // 04 pool restrooms: two pavilions north and south of the deck (women / men / accessible WC + janitor)
 function pavilion(x,z,w,d,face){flat(rectShape(x-w/2-1.5,z-d/2-1.5,x+w/2+1.5,z+d/2+1.5),MAT.paveLight,.07,A);
  mesh(new T.BoxGeometry(w,3,d),MAT.terra,x,1.5,z,A);mesh(new T.BoxGeometry(w+.4,.14,d+.4),MAT.sandst,x,3.07,z,A);{const lv=[];for(let i=0;i<Math.round((w+2)/.45);i++)lv.push([x-(w+2)/2+.2+i*.45,3.3,z]);inst(new T.BoxGeometry(.12,.32,d+2.2),MAT.oak,lv,A);[-1,1].forEach(q=>mesh(new T.BoxGeometry(w+2.2,.22,.18),MAT.blackM,x,3.3,z+q*(d/2+1.05),A))}
  const fz=z+face*(d/2+.02);const sl=[];for(let i=0;i<Math.round(w/.18);i++)sl.push([x-w/2+.2+i*.18,1.4,fz+face*.06]);inst(new T.BoxGeometry(.06,2.6,.06),MAT.timber,sl,A);
  ['WOMEN','MEN','ACCESSIBLE WC'].forEach((l,i)=>{const dx=x-w/2+w*(i+.5)/3;mesh(new T.BoxGeometry(1,2.2,.06),MAT.dark,dx,1.1,fz+face*.12,A);const s=sign(l,'#1c5425','#ffffff',1,.25);s.position.set(dx,2.45,fz+face*.16);s.rotation.y=face>0?0:Math.PI;A.add(s)})}
 pavilion(-38.6,-32.4,9,5.5,1);pavilion(7,10,7,4.5,-1);
 // 05 open-air showers (one at each pavilion, one between on the south side)
 [[-33,-29.4],[11.5,8],[-9.6,13.4]].forEach(p=>{mesh(new T.BoxGeometry(1.8,.08,1.8),MAT.oak,p[0],.1,p[1],A);mesh(new T.BoxGeometry(.14,2.6,.14),MAT.blackM,p[0],1.35,p[1],A);mesh(new T.BoxGeometry(.6,.05,.05),MAT.blackM,p[0]+.3,2.6,p[1],A);mesh(new T.CylinderGeometry(.16,.16,.03,16),MAT.blackM,p[0]+.55,2.56,p[1],A)});
 // 06 towel kiosk & medical aid station
 flat(ellShape(-22.4,-32,4.3,4.3),MAT.paveLight,.07,A);mesh(new T.CylinderGeometry(2.4,2.4,2.8,24,1,false,.5,5.3),MAT.terra,-22.4,1.4,-32,A);mesh(new T.CylinderGeometry(2.38,2.38,1,24),MAT.timber,-22.4,.5,-32,A);
 mesh(new T.ConeGeometry(3.7,1.7,32,1,true),MAT.oak,-22.4,3.65,-32,A);mesh(new T.CylinderGeometry(3.72,3.72,.14,32),MAT.blackM,-22.4,2.82,-32,A);mesh(new T.ConeGeometry(.8,.6,24),MAT.terra,-22.4,4.65,-32,A);
 {const s=sign('TOWELS · FIRST AID','#ffffff','#1c5425',2.2,.5);s.position.set(-22.4,2.95,-28.58);A.add(s);const cr=sign('+','#c0392b','#ffffff',.5,.5);cr.position.set(-21.1,2.95,-28.56);A.add(cr)}
 // guest room blocks
 BLK.forEach(b=>block(b[2],b[3],10.5,b[0],b[1],b[4],3));
 // 10 main building (existing), entrance canopy
 block(44,44,14,147,-72,0,3);
 mesh(new T.BoxGeometry(16,.6,9),MAT.white,147,5,-98.5);[[-7,-102.5],[7,-102.5]].forEach(c=>mesh(new T.CylinderGeometry(.35,.35,5,12),MAT.plaster,147+c[0],2.5,c[1]));flat(rectShape(139,-103,155,-94),MAT.pave,.06,K);
 // 08 restaurant: outdoor dining (02) on the piazza side, folding glass, indoor hall (01), bar (03) west end, guest restrooms (04) south
 const cream=MAT.plaster;
 mesh(new T.BoxGeometry(12,.3,48),MAT.deck,88,.15,-8,A);
 mesh(new T.BoxGeometry(12,4,5),cream,88,2,-29.5,A);mesh(new T.BoxGeometry(12,4,9),cream,88,2,11.5,A);
 for(let i=0;i<6;i++)for(let j=0;j<2;j++)mesh(new T.BoxGeometry(.25,4,.25),MAT.timber,82.4+j*11.2,2,-26+i*6.4,A);
 for(let i=0;i<16;i++)for(const o of[-.22,.22])mesh(new T.BoxGeometry(12.4,.34,.14),MAT.oakD,88,4.15,-26.5+i*2.1+o,A);
 const dt=[];for(let i=0;i<5;i++)for(let j=0;j<2;j++)dt.push([85+j*5,.75,-23+i*6]);inst(new T.CylinderGeometry(.6,.6,.05,20),M({color:'#efe8dc',roughness:.5}),dt,A);inst(new T.CylinderGeometry(.05,.05,.7,6).translate(0,-.36,0),MAT.dark,dt,A);
 const ch=[];dt.forEach(t=>{for(let k=0;k<4;k++){const a=k*1.57+.4;ch.push([t[0]+Math.cos(a)*1,.45,t[2]+Math.sin(a)*1,-a])}});inst(new T.BoxGeometry(.45,.06,.45),M({color:'#c9b08c'}),ch,A);
 mesh(new T.BoxGeometry(22,6,48),cream,105,3,-8,A);mesh(new T.BoxGeometry(.2,4.4,32),MAT.glass,93.9,2.6,-10,A);for(let i=0;i<=10;i++)mesh(new T.BoxGeometry(.12,4.4,.1),MAT.dark,93.85,2.6,-26+i*3.2,A);
 // rooftop bar (operator brief 27 Nov: ~600 m2 on the north half, pool view, 400 seats + 8 counter seats)
 mesh(new T.BoxGeometry(22,.4,27),MAT.deck,105,6.2,-18.5,A);
 mesh(new T.BoxGeometry(22.2,1.1,.05),MAT.glass,105,6.95,-32,A);mesh(new T.BoxGeometry(.05,1.1,27),MAT.glass,94,6.95,-18.5,A);mesh(new T.BoxGeometry(22.2,1.1,.05),MAT.glass,105,6.95,-5,A);
 for(let i=0;i<12;i++)mesh(new T.BoxGeometry(20,.15,.25),MAT.timber,105,9.25,-31+i*2.2,A);for(let i=0;i<8;i++)mesh(new T.BoxGeometry(.2,2.8,.2),MAT.dark,96+(i%4)*6,7.8,-30+Math.floor(i/4)*22,A);
 mesh(new T.BoxGeometry(1.2,1.1,7),M({color:'#3b2a1e',roughness:.5}),113,6.95,-18.5,A);const stl=[];for(let i=0;i<8;i++)stl.push([111.9,6.8,-21.6+i*.9]);inst(new T.CylinderGeometry(.22,.22,.8,10),MAT.dark,stl,A);
 const rt=[],rs=[];for(let i=0;i<5;i++)for(let j=0;j<7;j++){if(i===0||(i>=2&&i<=3&&j>=3&&j<=4))continue;rt.push([96.5+i*3.3,7.15,-29.5+j*3.4]);rs.push([95.7+i*3.3,6.65,-29.5+j*3.4]);rs.push([97.3+i*3.3,6.65,-29.5+j*3.4])}
 inst(new T.CylinderGeometry(.45,.45,.05,16),M({color:'#efe8dc',roughness:.5}),rt,A);inst(new T.CylinderGeometry(.05,.07,.74,8).translate(0,-.38,0),MAT.dark,rt,A);
 {const cm=M({color:'#b98f5e',roughness:.7}),cu=M({color:'#f1ece2',roughness:.9});inst(new T.BoxGeometry(.5,.08,.5).translate(0,.2,0),cu,rs,A);inst(new T.BoxGeometry(.5,.06,.5).translate(0,.13,0),cm,rs,A);const lg=[],bk=[];rs.forEach((q,i)=>{const sg=i%2?1:-1;bk.push([q[0]+sg*.24,q[1]+.5,q[2],0]);for(const a of[-.2,.2])for(const b of[-.2,.2])lg.push([q[0]+a,q[1]-.08,q[2]+b,0])});inst(new T.BoxGeometry(.05,.5,.5),cm,bk,A);inst(new T.BoxGeometry(.05,.44,.05),cm,lg,A);
  mesh(new T.BoxGeometry(1.5,.08,7.3),M({color:'#e9dfcc',roughness:.35}),113,7.54,-18.5,A);mesh(new T.BoxGeometry(.5,2.2,7),M({color:'#3b2a1e',roughness:.5}),115.4,7.5,-18.5,A);for(let i=0;i<3;i++)mesh(new T.BoxGeometry(.3,.05,6.6),MAT.timber,115.1,7.3+i*.5,-18.5,A);
  const pl=[];for(let i=0;i<7;i++){pl.push([94.9,6.75,-30+i*3.9,0]);VEG.bushA.push([94.9,7.0,-30+i*3.9,i,.55])}for(let i=0;i<5;i++){pl.push([97+i*4,6.75,-31.3,0]);VEG.bushA.push([97+i*4,7.0,-31.3,i,.55])}inst(new T.BoxGeometry(.9,.7,.9),MAT.sandst,pl,A);
  const so=[],sb=[],lt=[];for(let j=0;j<7;j++){const z=-29.5+j*3.4;so.push([97.3,6.72,z,0]);sb.push([97.95,7.0,z,0]);lt.push([96.1,6.62,z,0])}
  inst(new T.BoxGeometry(.9,.42,2.0),M({color:'#efe7da',roughness:.9}),so,A);inst(new T.BoxGeometry(.22,.95,2.0),M({color:'#b98f5e',roughness:.7}),sb,A);inst(new T.CylinderGeometry(.38,.38,.36,16),MAT.timber,lt,A);
  const bx=104.75,bz=-16.2;mesh(new T.BoxGeometry(5.2,1.1,3.0),M({color:'#3b2a1e',roughness:.5}),bx,6.95,bz,A);mesh(new T.BoxGeometry(5.6,.08,3.4),M({color:'#e9dfcc',roughness:.35}),bx,7.54,bz,A);mesh(new T.BoxGeometry(3.6,.5,1.4),M({color:'#2a1d14',roughness:.5}),bx,7.8,bz,A);
  const st2=[];for(let k=0;k<5;k++){st2.push([bx-2.2+k*1.1,6.8,bz-2.05,0]);st2.push([bx-2.2+k*1.1,6.8,bz+2.05,0])}for(let k=0;k<2;k++){st2.push([bx-3.15,6.8,bz-.6+k*1.2,0]);st2.push([bx+3.15,6.8,bz-.6+k*1.2,0])}inst(new T.CylinderGeometry(.2,.2,.8,10),MAT.dark,st2,A)}
 for(let k=0;k<12;k++)mesh(new T.BoxGeometry(2,.5,.6),MAT.paveLight,92.8,.25+k*.5,2-k*.6,A);
 mesh(new T.BoxGeometry(3,7.5,3),cream,117.5,3.75,-12,A);mesh(new T.BoxGeometry(2.4,7.5,2.4),cream,117.5,3.75,-8,A);mesh(new T.BoxGeometry(1.5,7.2,1.5),cream,115,3.6,-30,A);
 // 09 service ramp + bridge, back kitchen, staff zone, off-loading
 strip(122,-10,6,40,0,MAT.road,.06,A);mesh(new T.BoxGeometry(11,.6,3),MAT.white,121.5,4.6,-28,A);
 mesh(new T.BoxGeometry(19,5,29),cream,136.5,2.5,-17.5,A);mesh(new T.BoxGeometry(14,3.5,8),cream,134,1.75,1,A);
 for(let i=0;i<4;i++)mesh(new T.BoxGeometry(2.4,1.2,1.6),MAT.steel,130+i*4,5.6,-24,A);
 strip(135,-42,34,15,0,MAT.road,.06,A);
 const stk=[];[[82,-32,116,-32],[116,-32,116,16],[116,16,82,16],[82,16,82,-32],[127,-32,146,-32],[146,-32,146,-3],[146,-3,127,-3],[127,-3,127,-32]].forEach(s=>{for(let i=0;i<8;i++){const t=i/8;stk.push([s[0]+(s[2]-s[0])*t,.5,s[1]+(s[3]-s[1])*t])}});inst(new T.BoxGeometry(.12,1,.12),M({color:'#c0392b'}),stk,B);
 // spa by the sea (optional)
 mesh(new T.BoxGeometry(22,4,14),cream,110,2,98,A);mesh(new T.BoxGeometry(26,.5,18),MAT.deck,110,4.25,98,A);
 flat(ellShape(110,110,8.6,4),coping,.1,A);flat(ellShape(110,110,8,3.4),M({map:MAT.mosaic,color:'#9edbe3'}),.11,A);flat(ellShape(110,110,8,3.4),MAT.water,.14,A);for(let i=0;i<8;i++)umbrella(96+i*4,115.5,A,0);
 const sr=[];for(let i=0;i<40;i++)sr.push([100+(i%10)*2.2,.5,92+Math.floor(i/10)*4]);inst(new T.CylinderGeometry(.03,.03,1,4),rb,sr,B);mesh(new T.BoxGeometry(22,.4,14),MAT.conc,110,.2,98,B);
 // trees on the lawns, palms around the pool deck, hedges along the south strip
 const blkHit=(x,z)=>BLK.some(b=>{const c=Math.cos(b[4]),s=Math.sin(b[4]),dx=x-b[0],dz=z-b[1],lx=dx*c-dz*s,lz=dx*s+dz*c;return Math.abs(lx)<b[2]/2+3&&Math.abs(lz)<b[3]/2+3});
 let n=0,nt=0;while(nt<300&&n<9000){n++;const x=-144+rnd()*292,z=-74+rnd()*140;
  if(blkHit(x,z)||Math.hypot(x+52,z-14)<10||Math.hypot(x-48,z-22)<8||inAny(x,z,DECK,1.5)||Math.hypot(x-PZ[0],z-PZ[1])<19||(x>78&&x<150&&z>-52&&z<20)||(x>122&&z<-46)||Math.hypot(x+4,z+33.6)<10||Math.hypot(x+38.6,z+32.4)<8||Math.hypot(x+22.4,z+32)<6)continue;
  nt++;if(rnd()<.18)palm(x,z,.9+rnd()*.3,K);else tree(x,z,.8+rnd()*.5,A);if(rnd()<.5)VEG.bushA.push([x+(rnd()-.5)*4,0,z+(rnd()-.5)*4,rnd()*6,.8+rnd()*.6])}
 for(let i=0;i<40;i++){const e=DECK[i%2],a=i/40*Math.PI*4+.3;const x=e[0]+Math.cos(a)*(e[2]+3.5),z=e[1]+Math.sin(a)*(e[3]+3.5);if(!inAny(x,z,DECK,.5)&&Math.hypot(x+52,z-14)>8)palm(x,z,.9+rnd()*.3,A)}
 ISLE.forEach(e=>palm(e[0],e[1],.8,A));for(let i=0;i<12;i++)palm(-60+i*10,-88,1,K);
 for(let x=-148;x<150;x+=1.6)VEG.bushA.push([x,0,76+rnd(),rnd()*3,1+rnd()*.4]);for(let i=0;i<14;i++)palm(-130+i*20,108,1.1,A);
 const sc=[];for(let i=0;i<160;i++)sc.push([(rnd()-.5)*290,.05,(rnd()-.5)*150,rnd()*6,.2+rnd()*.3,0,.5]);inst(new T.IcosahedronGeometry(.8,1),M({color:'#8a8656',roughness:1,flatShading:true}),sc,B);
 // staff housing
 for(let k=0;k<3;k++){const bx=STAFF.x,bz=STAFF.z+k*30-30;
  const am=facMat(16,3,1),ae=facMat(3,3,1);mesh(new T.BoxGeometry(62,10.5,13),[ae,ae,MAT.gravel,MAT.gravel,am,am],bx,5.25,bz,A);
  for(let f=0;f<4;f++)mesh(new T.BoxGeometry(62,.35,13),MAT.conc,bx,f*3.5+.17,bz,B);
  for(let i=0;i<=10;i++)for(let j=0;j<2;j++)mesh(new T.BoxGeometry(.4,10.5,.4),MAT.conc,bx-31+i*6.2,5.25,bz-6+j*12,B);
  mesh(new T.BoxGeometry(62,3.3,.3),M({color:'#8a7d6e'}),bx,1.7,bz+6,B)}
 flat(rectShape(STAFF.x-45,STAFF.z-55,STAFF.x+45,STAFF.z+40),MAT.pave,.03,A);
 for(let i=0;i<14;i++)palm(STAFF.x-40+i*6,STAFF.z+30,1,A);
 for(let i=0;i<10;i++)mesh(new T.CylinderGeometry(1.2,1.2,2.6,16),MAT.white,STAFF.x+40,1.3,STAFF.z-20+i*3,K);
 room();
 buildBalconies();buildVeg();buildFur();
}
// ---------- family room, Rev 04 (plan + renders): entry/bath, sofa-bed room, bedroom, balcony ----------
function roundRect(w,h,r){const s=new T.Shape();s.moveTo(-w/2+r,0);s.lineTo(w/2-r,0);s.quadraticCurveTo(w/2,0,w/2,r);s.lineTo(w/2,h-r);s.quadraticCurveTo(w/2,h,w/2-r,h);s.lineTo(-w/2+r,h);s.quadraticCurveTo(-w/2,h,-w/2,h-r);s.lineTo(-w/2,r);s.quadraticCurveTo(-w/2,0,-w/2+r,0);return s}
function room(){const o=ROOM,W=4,H=2.9,Z0=-6.4,ZW=4.9,ZB=7.0;
 const RA=new T.Group(),RB=new T.Group();[RA,RB].forEach(g=>{g.position.copy(o);g.scale.x=-1});A.add(RA);B.add(RB); // mirrored so the bed sits on the left, as in the render
 const sh=(g,m,x,y,z,grp)=>mesh(g,m,x,y,z,grp===B?RB:RA);
 const oakC=(()=>{const N=512,G=fbm(N,5,4),c=cnv(N,N),x=c.getContext('2d'),d=x.createImageData(N,N);for(let y=0;y<N;y++)for(let i=0;i<N;i++){const g=G[((y>>3)%N)*N+i];const s=.86+.11*Math.sin(i*.05+g*14)+.18*g;const p=(y*N+i)*4;d.data[p]=200*s;d.data[p+1]=160*s;d.data[p+2]=114*s;d.data[p+3]=255}x.putImageData(d,0,0);return c})();
 const oak=tex(oakC,[2,2]);
 const slat=(()=>{const c=cnv(256,256),x=c.getContext('2d');x.drawImage(oakC,0,0,256,256);for(let i=0;i<256;i+=12){x.fillStyle='rgba(70,45,20,.45)';x.fillRect(i,0,2,256)}return tex(c)})();
 const stone=(()=>{const N=512,G=fbm(N,6,4),c=paint(G,N,['#d5c8b4','#ddd1bf','#e5dbcb'],v=>(v-.2)*1.4),x=c.getContext('2d');x.strokeStyle='rgba(150,135,110,.6)';x.lineWidth=2;x.strokeRect(1,1,N-2,N-2);x.beginPath();x.moveTo(N/2,0);x.lineTo(N/2,N);x.moveTo(0,N/2);x.lineTo(N,N/2);x.stroke();return tex(c,[W/1.2,(ZB-Z0)/1.2])})();
 const runner=(()=>{const c=cnv(256,512),x=c.getContext('2d');x.fillStyle='#e9dfcf';x.fillRect(0,0,256,512);for(let i=0;i<512;i+=40){x.fillStyle='#a88c6e';x.fillRect(0,i,256,10);x.fillStyle='#cdbba2';x.fillRect(0,i+18,256,5)}x.strokeStyle='#a88c6e';x.lineWidth=10;x.strokeRect(5,5,246,502);for(let i=0;i<4000;i++){x.fillStyle=`rgba(80,60,40,${rnd()*.08})`;x.fillRect(rnd()*256,rnd()*512,2,2)}return tex(c)})();
 const marble=(()=>{const c=cnv(256,256),x=c.getContext('2d');x.fillStyle='#f1eee9';x.fillRect(0,0,256,256);for(let i=0;i<14;i++){x.strokeStyle='rgba(150,140,130,.35)';x.beginPath();x.moveTo(rnd()*256,0);x.bezierCurveTo(rnd()*256,80,rnd()*256,170,rnd()*256,256);x.stroke()}return tex(c)})();
 const art=(()=>{const c=cnv(256,320),x=c.getContext('2d');x.fillStyle='#f1e4cf';x.fillRect(0,0,256,320);const cl=['#d9774b','#e8b27a','#5fa8b5','#c9583a','#8fb98a','#e9d29a'];for(let i=0;i<60;i++){x.fillStyle=cl[i%6];x.globalAlpha=.6;x.beginPath();x.ellipse(rnd()*256,rnd()*320,10+rnd()*40,5+rnd()*14,rnd(),0,7);x.fill()}x.globalAlpha=1;x.strokeStyle='#b8935f';x.lineWidth=10;x.strokeRect(0,0,256,320);return tex(c)})();
 const fabN=tex(nrm(fbm(256,3,64),256,1.2),[8,8],1);
 const oakM=M({map:oak,roughness:.55}),slatM=M({map:slat,roughness:.55}),marM=M({map:marble,roughness:.2}),white=M({color:'#faf7f1',normalMap:fabN,normalScale:new T.Vector2(.3,.3)}),black=M({color:'#1e1e1e',roughness:.35}),cush=M({color:'#ede5d8',normalMap:fabN,normalScale:new T.Vector2(.4,.4)}),
  taupe=M({color:'#a99b88',normalMap:fabN,normalScale:new T.Vector2(.6,.6)}),brownF=M({color:'#8c6b52',normalMap:fabN,normalScale:new T.Vector2(.5,.5)}),rattan=M({color:'#cdae84',normalMap:fabN,normalScale:new T.Vector2(1,1)}),drape=M({color:'#8a6e57',side:T.DoubleSide,normalMap:fabN}),sheer=M({color:'#f7f2ea',transparent:true,opacity:.35,side:T.DoubleSide}),
  shade=M({color:'#f5ead2',emissive:'#f2c877',emissiveIntensity:.9,side:T.DoubleSide}),terra=M({color:'#8c5a3c',roughness:.35}),wallA=M({map:tex(MAT.plasterC,[1,1]),roughness:.92}),wallB=MAT.conc,ceil=M({color:'#f3eee6'});
 const L=ZB-Z0,Lin=ZW-Z0;
 sh(new T.BoxGeometry(W,.1,L),M({map:stone,roughness:.35}),0,-.05,(Z0+ZB)/2);sh(new T.BoxGeometry(W,.1,L),MAT.conc,0,-.05,(Z0+ZB)/2,B);
 [[A,wallA],[B,wallB]].forEach(([g,m])=>{sh(new T.BoxGeometry(W+.2,.12,L),g===A?ceil:m,0,H+.06,(Z0+ZB)/2,g);sh(new T.BoxGeometry(.12,H,L),m,-W/2-.06,H/2,(Z0+ZB)/2,g);sh(new T.BoxGeometry(.12,H,L),m,W/2+.06,H/2,(Z0+ZB)/2,g);sh(new T.BoxGeometry(W,H,.12),m,0,H/2,Z0-.06,g);
  sh(new T.BoxGeometry(W,.35,.15),m,0,H-.17,ZW,g);sh(new T.BoxGeometry(.25,H,.15),m,-W/2+.12,H/2,ZW,g);sh(new T.BoxGeometry(.25,H,.15),m,W/2-.12,H/2,ZW,g);
  sh(new T.BoxGeometry(2.3,H,.12),m,-0.85,H/2,0,g);sh(new T.BoxGeometry(.3,H,.12),m,1.85,H/2,0,g);sh(new T.BoxGeometry(1.4,.8,.12),m,1,H-.4,0,g);
  sh(new T.BoxGeometry(.12,H,3.1),m,-.4,H/2,-4.55,g);sh(new T.BoxGeometry(.9,H,.12),m,-1.55,H/2,-3,g);sh(new T.BoxGeometry(1.2,H,.12),m,1.4,H/2,-2.8,g);
  sh(new T.BoxGeometry(W,.5,.15),m,0,.25,ZB,g)});
 [-W/2+.01,W/2-.01].forEach(x=>sh(new T.BoxGeometry(.02,.08,Lin),oakM,x,.04,(Z0+ZW)/2));
 sh(new T.BoxGeometry(W,.3,.7),ceil,0,H-.15,ZW-.45);sh(new T.BoxGeometry(W-.1,.03,.04),M({color:'#ffe7b8',emissive:'#ffd08a',emissiveIntensity:1.6}),0,H-.32,ZW-.82);
 const fram=M({color:'#b9b2a6',metalness:.6,roughness:.3});
 sh(new T.BoxGeometry(W-.5,H-.35,.02),MAT.glass,0,(H-.35)/2,ZW);
 for(let i=0;i<=4;i++)sh(new T.BoxGeometry(.05,H-.35,.07),fram,-1.75+i*.875,(H-.35)/2,ZW);sh(new T.BoxGeometry(W-.5,.05,.07),fram,0,.03,ZW);
 [[-1.6,.75],[1.6,.75]].forEach(d=>{const g=new T.BoxGeometry(d[1],H-.4,.1,24,1,1);const p=g.attributes.position;for(let i=0;i<p.count;i++)p.setZ(i,p.getZ(i)+Math.sin(p.getX(i)*18)*.05);g.computeVertexNormals();sh(g,drape,d[0],(H-.4)/2,ZW-.25)});
 [[-1.05,.45],[1.05,.45]].forEach(d=>sh(new T.BoxGeometry(d[1],H-.42,.02),sheer,d[0],(H-.42)/2,ZW-.18));
 sh(new T.BoxGeometry(W-.2,.04,.06),fram,0,H-.33,ZW-.25);
 {const g=new T.ExtrudeGeometry(roundRect(3.7,1.35,.35),{depth:.05,bevelEnabled:true,bevelThickness:.01,bevelSize:.01,bevelSegments:2});const hb=sh(g,oakM,-W/2+.01,0,2.25);hb.rotation.y=Math.PI/2}
 sh(RoundedBox(.06,.8,1.9),brownF,-W/2+.09,.95,2.25);[-1.02,1.02].forEach(dz=>sh(new T.BoxGeometry(.04,1.3,.04),M({color:'#b08a5e'}),-W/2+.08,.66,2.25+dz));
 sh(RoundedBox(2.1,.36,1.95),brownF,-W/2+1.15,.2,2.25);sh(RoundedBox(2.0,.24,1.88),white,-W/2+1.15,.5,2.25);sh(RoundedBox(1.5,.06,1.96),M({color:'#f4f0e8',normalMap:fabN}),-W/2+1.42,.64,2.25);
 sh(RoundedBox(.65,.07,2.0),M({color:'#e4daca',normalMap:fabN}),-W/2+1.85,.67,2.25);
 [1.65,1.85,2.65,2.85].forEach((z,i)=>{const pw=sh(new T.CapsuleGeometry(.12,.5,4,10),M({color:i%2?'#e9e2d6':'#f7f4ee',normalMap:fabN}),-W/2+.3+(i%2)*.16,.82,z-.1+(i>1?.1:0));pw.rotation.set(Math.PI/2,0,-.3)});
 [.72,3.78].forEach(z=>{sh(new T.BoxGeometry(.48,.5,.5),oakM,-W/2+.3,.25,z);sh(new T.BoxGeometry(.5,.03,.52),marM,-W/2+.3,.515,z);sh(new T.SphereGeometry(.12,20,14),terra,-W/2+.3,.63,z);sh(new T.CylinderGeometry(.14,.17,.2,24,1,true),shade,-W/2+.3,.83,z);
  sh(new T.BoxGeometry(.12,.05,.05),black,-W/2+.08,1.15,z+(z<2?.3:-.3))});
 sh(new T.BoxGeometry(.12,.06,.2),black,-W/2+.36,.56,.6);
 function chair(x,z,r){const g=new T.Group();const add=(geo,m,px,py,pz)=>{const q=new T.Mesh(geo,m);q.position.set(px,py,pz);q.castShadow=q.receiveShadow=true;g.add(q)};
  [[-.28,-.28],[.28,-.28],[-.28,.28],[.28,.28]].forEach(c=>add(new T.CylinderGeometry(.022,.018,.42,8),oakM,c[0],.21,c[1]));add(new T.BoxGeometry(.62,.05,.62),oakM,0,.42,0);add(RoundedBox(.58,.1,.58),cush,0,.5,0);
  add(new T.BoxGeometry(.62,.5,.04),rattan,0,.7,-.29);add(RoundedBox(.56,.4,.08),cush,0,.76,-.24);[-.31,.31].forEach(s=>add(new T.BoxGeometry(.04,.05,.62),oakM,s,.66,0));
  g.position.set(x,0,z);g.rotation.y=r;RA.add(g)}
 chair(-1.25,4.25,Math.PI/2+.5);chair(.45,4.3,-Math.PI/2-.5);
 sh(new T.CylinderGeometry(.42,.42,.04,40),oakM,-.4,.7,4.3);sh(new T.CylinderGeometry(.05,.05,.68,12),oakM,-.4,.35,4.3);sh(new T.CylinderGeometry(.22,.22,.03,24),oakM,-.4,.015,4.3);
 [[-1.72,4.6],[1.72,.32]].forEach(p=>{sh(new T.CylinderGeometry(.04,.09,1.35,14),oakM,p[0],.68,p[1]);sh(new T.CylinderGeometry(.2,.2,.32,24,1,true),shade,p[0],1.5,p[1])});
 sh(new T.BoxGeometry(.04,1.05,2.7),oakM,W/2-.02,1.75,2.65);sh(new T.BoxGeometry(.02,.85,.75),M({color:'#dce4e6',metalness:1,roughness:.04}),W/2-.05,1.72,3.55);sh(new T.BoxGeometry(.03,.62,1.1),M({color:'#0d0d0d',roughness:.15,metalness:.3}),W/2-.06,1.78,2.35);
 {const a=sh(new T.PlaneGeometry(.6,.78),M({map:art}),W/2-.01,1.7,4.38);a.rotation.y=-Math.PI/2}
 sh(new T.BoxGeometry(.55,.035,2.7),marM,W/2-.29,.77,2.65);sh(new T.BoxGeometry(.55,.12,2.7),oakM,W/2-.29,.69,2.65);[1.32,3.98].forEach(z=>sh(new T.BoxGeometry(.5,.66,.05),oakM,W/2-.29,.33,z));
 sh(new T.BoxGeometry(.14,.05,.14),oakM,W/2-.35,.81,3.3);sh(new T.CylinderGeometry(.08,.11,.14,16,1,true),shade,W/2-.35,.92,3.3);
 sh(new T.BoxGeometry(.5,.85,.62),oakM,W/2-.27,.43,.92);sh(new T.PlaneGeometry(.62,.8),slatM,W/2-.53,.43,.92).rotation.y=-Math.PI/2;sh(new T.BoxGeometry(.52,.03,.64),marM,W/2-.27,.87,.92);
 sh(new T.BoxGeometry(.28,.32,.22),black,W/2-.3,1.05,.8);sh(new T.BoxGeometry(.3,.02,.2),M({color:'#3a2a20'}),W/2-.3,.9,1.08);
 chair(1.25,2.55,Math.PI/2);
 {const r=sh(new T.PlaneGeometry(.8,1.9),M({map:runner,roughness:1}),.85,.012,2.3);r.rotation.x=-Math.PI/2}
 [-2.3,-.7].forEach(z=>{sh(new T.BoxGeometry(1.8,.12,.88),oakM,-W/2+1.0,.2,z);sh(RoundedBox(1.75,.3,.84),taupe,-W/2+1.0,.41,z);sh(RoundedBox(.22,.38,.84),taupe,-W/2+.2,.72,z);
  const s=z<-1?-1:1;sh(RoundedBox(1.5,.32,.2),taupe,-W/2+1.05,.68,z+s*.34);sh(RoundedBox(.18,.38,.45),M({color:'#b4a692',normalMap:fabN}),-W/2+.4,.75,z-s*.05).rotation.z=-.3});
 sh(new T.BoxGeometry(.45,.5,.4),oakM,-W/2+.3,.25,-1.5);sh(new T.BoxGeometry(.46,.03,.42),marM,-W/2+.3,.515,-1.5);
 [[-1.85,.17],[-1.5,.24],[-1.15,.17]].forEach(d=>{const c=sh(new T.CylinderGeometry(d[1],d[1],.03,32),M({color:'#d2a774',emissive:'#e8b070',emissiveIntensity:.35}),-W/2+.03,1.7,d[0]);c.rotation.z=Math.PI/2});
 {const r=sh(new T.PlaneGeometry(.7,1.7),M({map:runner,roughness:1}),1.05,.012,-1.35);r.rotation.x=-Math.PI/2}
 sh(new T.BoxGeometry(.38,.45,1.5),oakM,W/2-.25,.23,-1.4);
 sh(new T.BoxGeometry(.05,2.1,.9),oakM,1.0,1.05,.35).rotation.y=-1.1;
 sh(new T.BoxGeometry(.6,2.5,2.9),oakM,W/2-.3,1.25,-4.7);sh(new T.PlaneGeometry(2.9,.9),slatM,W/2-.61,.5,-4.7).rotation.y=-Math.PI/2;
 sh(new T.BoxGeometry(.85,2.1,.05),oakM,-.85,1.05,-2.97);sh(new T.BoxGeometry(1.0,2.15,.05),oakM,.8,1.07,Z0+.03);
 {const g=new T.Group();const fr=M({color:'#d9c29e'});const a=(geo,m,x,y,z,rx)=>{const q=new T.Mesh(geo,m);q.position.set(x,y,z);if(rx)q.rotation.x=rx;q.castShadow=true;g.add(q)};
  a(new T.BoxGeometry(.7,.05,.8),rattan,0,.3,0,-.15);a(new T.BoxGeometry(.7,.05,.75),rattan,0,.62,-.5,-1.1);[-.36,.36].forEach(s=>{a(new T.BoxGeometry(.04,.04,1.2),fr,s,.35,-.1,-.5);a(new T.BoxGeometry(.04,.04,1.1),fr,s,.3,0,.6)});
  g.position.set(-1.3,0,6.1);g.rotation.y=Math.PI*.9;RA.add(g)}
 sh(new T.CylinderGeometry(.2,.17,.5,20),M({color:'#e9dfd0'}),-.65,.25,6.1);
 sh(new T.CylinderGeometry(.42,.42,.04,32),M({color:'#ece4d8'}),1.0,.72,6.0);sh(new T.CylinderGeometry(.05,.07,.7,12),M({color:'#ece4d8'}),1.0,.36,6.0);sh(new T.CylinderGeometry(.28,.3,.04,20),M({color:'#ece4d8'}),1.0,.02,6.0);
 sh(new T.SphereGeometry(.1,16,12),M({color:'#faf7f1'}),1.0,.82,6.0);
 chair(.4,6.0,Math.PI/2);chair(1.6,6.0,-Math.PI/2);
 [-1.98,1.98].forEach(x=>sh(new T.SphereGeometry(.12,16,8,0,Math.PI*2,0,Math.PI/2),M({color:'#fff6e6',emissive:'#ffd69a',emissiveIntensity:.8}),x,1.85,5.9));
 {const gc=cnv(256,32),gx=gc.getContext('2d');gx.fillStyle='#f4f1ea';gx.fillRect(0,0,256,32);gx.fillStyle='#2a2a2a';for(let i=0;i<3;i++)gx.fillRect(6,5+i*8,244,4);const gm=M({map:tex(gc),roughness:.5});
  const rc=cnv(128,128),rx=rc.getContext('2d');rx.fillStyle='#f4f1ea';rx.fillRect(0,0,128,128);rx.fillStyle='#3a3a3a';for(let i=0;i<11;i++)rx.fillRect(8,10+i*10,112,4);const rm=M({map:tex(rc),roughness:.5});
  sh(new T.BoxGeometry(W,.42,.62),ceil,0,H-.21,.37);sh(new T.BoxGeometry(1.3,.14,.02),gm,-.85,H-.2,.69);sh(new T.BoxGeometry(.62,.02,.42),rm,-.85,H-.43,.37);
  sh(new T.BoxGeometry(1.1,.02,.12),gm,-.85,H-.005,-1.3);
  sh(new T.BoxGeometry(.02,.13,.09),M({color:'#f7f5f0',roughness:.4}),-W/2+.012,1.4,.95);sh(new T.BoxGeometry(.012,.05,.05),M({color:'#20262b',emissive:'#7fd18c',emissiveIntensity:.5}),-W/2+.026,1.42,.95);
  [[0,2.6],[.6,-1.6]].forEach(q=>sh(new T.CylinderGeometry(.07,.08,.035,20),M({color:'#fbfaf7',roughness:.4}),q[0],H-.018,q[1]))}
 {const dl=M({color:'#fffaf0',emissive:'#ffe2b0',emissiveIntensity:1.4}),pl=M({color:'#f4f2ee',roughness:.4}),dk=M({color:'#2a2a2a'});
  [[-1.2,1.2],[1.2,1.2],[-1.2,3.4],[1.2,3.4],[-1.2,-1.6],[1.2,-1.6],[.9,-4.6]].forEach(q=>{sh(new T.CylinderGeometry(.06,.06,.012,16),dl,q[0],H-.006,q[1]);sh(new T.TorusGeometry(.068,.01,6,20).rotateX(Math.PI/2),pl,q[0],H-.008,q[1])});
  sh(new T.BoxGeometry(.012,.09,.16),pl,-W/2+.008,1.2,.6);[[-.04],[.04]].forEach(d=>sh(new T.BoxGeometry(.008,.05,.03),dk,-W/2+.016,1.2,.6+d[0]));
  [[W/2-.008,.95,2.2],[W/2-.008,.95,3.0],[-W/2+.008,.55,3.6],[-W/2+.008,.55,1.4]].forEach(q=>{sh(new T.BoxGeometry(.012,.09,.09),pl,q[0],q[1],q[2]);sh(new T.CylinderGeometry(.022,.022,.014,12).rotateZ(Math.PI/2),dk,q[0]-Math.sign(q[0])*.004,q[1],q[2])})}
 // view out to the pool
 flat(rectShape(o.x-70,o.z+7.2,o.x+70,o.z+97),MAT.lawn,.01,A);flat(rectShape(o.x-30,o.z+8,o.x+30,o.z+13),MAT.deck,.02,A);
 flat(rectShape(o.x-28.6,o.z+12.6,o.x+28.6,o.z+35.4),MAT.paveLight,.025,A);flat(rectShape(o.x-28,o.z+13,o.x+28,o.z+35),M({map:MAT.mosaic,color:'#8fd3dc'}),.03,A);flat(rectShape(o.x-28,o.z+13,o.x+28,o.z+35),MAT.water,.06,A);
 for(let i=0;i<7;i++)palm(o.x-15+i*5,o.z+12+(i%2)*1.5,1,A);for(let i=0;i<9;i++)umbrella(o.x-16+i*4,o.z+10,A,0);for(let i=0;i<8;i++)palm(o.x-20+i*6,o.z+37,1.1,A);
 block(80,10,10.5,o.x,o.z+46,0,3);
 {const fm=facMat(6,3,1);[-1,1].forEach(s=>mesh(new T.BoxGeometry(24,10.5,14),[fm,fm,MAT.gravel,MAT.gravel,fm,fm],o.x+s*14.2,5.25,o.z,K))}
 const rbl=[];for(let i=0;i<24;i++)rbl.push([o.x+(rnd()-.5)*3.4,.08,o.z+Z0+rnd()*Lin,rnd()*3,.3+rnd()*.5]);inst(new T.DodecahedronGeometry(.3,0),MAT.conc,rbl,B);
 sh(new T.BoxGeometry(1.5,.25,2),M({color:'#c9b48e'}),1,.12,2.5,B);sh(new T.CylinderGeometry(.015,.015,1.2,4),M({color:'#111'}),.3,H-.6,2,B);
 [[0,2.5,1.8,'#ffd9a0',7],[0,2.5,-3,'#ffd9a0',4]].forEach(l=>{const p=new T.PointLight(l[3],l[4],9,1.6);p.position.set(o.x+l[0],o.y+l[1],o.z+l[2]);A.add(p)});
 RA.traverse(o=>{if(o.material&&!Array.isArray(o.material)&&o.material!==MAT.water&&o.material!==MAT.glass){o.material=o.material.clone();o.material.envMapIntensity=.28}});
 const pl2=new T.PointLight('#ffffff',5,12,1.6);pl2.position.set(o.x,o.y+2.5,o.z+1);B.add(pl2)}
const STOPS=[ // camera position, target
 [[118,9,-138],[147,6,-90]],
 [[-120,140,185],[-10,0,-5]],
 [[-52,4.5,14],[-36,0,-8]],
 [[ROOM.x+1.05,1.55,ROOM.z+.3],[ROOM.x-.45,1.15,ROOM.z+6]],
 [[48,20,22],[102,4,-10]],
 [[STAFF.x+75,32,STAFF.z+70],[STAFF.x,4,STAFF.z]],
 [[86,14,70],[110,1,102]],
 [[70,6,8],[49.6,.6,-7.6]],
 [[93.5,10.2,-33],[110,6.6,-15]]
];
function init(){R=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});LOW=matchMedia('(pointer:coarse)').matches||innerWidth<900||(navigator.hardwareConcurrency||8)<=4;PR=LOW?1:Math.min(devicePixelRatio,1.5);R.setPixelRatio(PR);R.shadowMap.enabled=true;R.shadowMap.type=T.PCFSoftShadowMap;R.toneMapping=T.ACESFilmicToneMapping;R.toneMappingExposure=.84;R.outputColorSpace=T.SRGBColorSpace;
 MAXA=R.capabilities.getMaxAnisotropy();
 S=new T.Scene();C=new T.PerspectiveCamera(55,1,.05,6000);
 sky=new T.Sky();sky.scale.setScalar(4500);const u=sky.material.uniforms;u.turbidity.value=2.2;u.rayleigh.value=2.4;u.mieCoefficient.value=.004;u.mieDirectionalG.value=.82;
 sunDir.setFromSphericalCoords(1,T.MathUtils.degToRad(90-36),T.MathUtils.degToRad(215));u.sunPosition.value.copy(sunDir);S.add(sky);
 const pm=new T.PMREMGenerator(R);const es=new T.Scene();const s2=new T.Sky();s2.scale.setScalar(1000);Object.keys(u).forEach(k=>{const v=u[k].value;s2.material.uniforms[k].value=v&&v.clone?v.clone():v});s2.material=s2.material.clone();s2.material.fragmentShader=s2.material.fragmentShader.replace('L0 += ( vSunE * 19000.0 * Fex ) * sundisk;','');es.add(s2);
 const gnd=new T.Mesh(new T.PlaneGeometry(4000,4000),new T.MeshBasicMaterial({color:'#b89a72'}));gnd.rotation.x=-Math.PI/2;gnd.position.y=-5;es.add(gnd);S.environment=pm.fromScene(es,.02).texture;try{const crt=new T.WebGLCubeRenderTarget(512,{type:T.HalfFloatType});const cc=new T.CubeCamera(1,5000,crt);cc.update(R,es);ptEnv=crt.texture}catch(e){ptOn=false}
 S.fog=new T.Fog('#dfe6ec',420,3400);sky.material=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,fog:false,uniforms:{sd:{value:sunDir.clone()}},vertexShader:'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec3 d;uniform vec3 sd;void main(){vec3 n=normalize(d);float h=clamp(n.y,0.,1.);vec3 c=mix(vec3(.93,.92,.88),vec3(.70,.82,.94),smoothstep(0.,.14,h));c=mix(c,vec3(.43,.63,.89),smoothstep(.12,.85,h));c=mix(c,vec3(.90,.87,.80),smoothstep(.0,-.06,n.y));float s=max(dot(n,normalize(sd)),0.);c+=vec3(1.,.97,.9)*smoothstep(.99992,.99997,s)*5.;c+=vec3(1.,.93,.78)*(pow(s,350.)*.55+pow(s,40.)*.18+pow(s,6.)*.10);gl_FragColor=vec4(c,1.);}'});
 S.add(new T.HemisphereLight('#e4eefb','#d2b28c',.62));sun=new T.DirectionalLight('#ffe2b8',3.3);sun.castShadow=true;sun.shadow.mapSize.set(LOW?1024:2048,LOW?1024:2048);const sc=sun.shadow.camera;sc.left=sc.bottom=-170;sc.right=sc.top=170;sc.far=900;sun.shadow.bias=-.0003;sun.shadow.normalBias=.04;S.add(sun);S.add(sun.target);
 S.add(K,A,B);build();setMode('b');
 if(!LOW)try{comp=new T.EffectComposer(R);comp.addPass(new T.RenderPass(S,C));gtao=new T.GTAOPass(S,C,800,600);gtao.blendIntensity=1;gtao.updateGtaoMaterial({radius:2.5,distanceExponent:1.4,thickness:1.5,scale:1.1,samples:12});gtao.updatePdMaterial({lumaPhi:10,depthPhi:2,normalPhi:3,radius:6,rings:2,samples:16});comp.addPass(gtao);comp.addPass(new T.OutputPass())}catch(e){console.warn('AO off',e);comp=null;gtao=null}
 const el=R.domElement;el.style.cssText='width:100%;height:100%;display:block;touch-action:none;cursor:grab';
 const down=e=>{const p=e.touches?e.touches[0]:e;drag={x:p.clientX,y:p.clientY,yaw,pitch};el.style.cursor='grabbing'};
 const move=e=>{if(!drag)return;const p=e.touches?e.touches[0]:e;yaw=drag.yaw-(p.clientX-drag.x)*.005;pitch=Math.max(-.5,Math.min(.6,drag.pitch+(p.clientY-drag.y)*.004))};
 const up=()=>{drag=null;el.style.cursor='grab'};
 el.addEventListener('mousedown',down);el.addEventListener('touchstart',down,{passive:true});addEventListener('mousemove',move);addEventListener('touchmove',move,{passive:true});addEventListener('mouseup',up);addEventListener('touchend',up);
 el.addEventListener('wheel',e=>{e.preventDefault();zoom=Math.max(.35,Math.min(1.8,zoom*(e.deltaY>0?1.08:.93)))},{passive:false});
 loop()}
function setMode(m){B.visible=m==='b';A.visible=m!=='b'}
function shadowFor(i){const r=i===3?14:i===2||i===4||i>6?90:170;const sc=sun.shadow.camera;sc.left=sc.bottom=-r;sc.right=sc.top=r;sc.updateProjectionMatrix();if(gtao)gtao.updateGtaoMaterial({radius:i===3?.6:i===2||i===4?2:3.5})}
function place(){const p=cam.p,t=cam.t;const off=p.clone().sub(t);const r=off.length()*zoom;const sp=new T.Spherical().setFromVector3(off);sp.radius=r;sp.theta+=yaw;sp.phi=Math.max(.15,Math.min(Math.PI-.15,sp.phi-pitch));
 C.position.copy(t).add(new T.Vector3().setFromSpherical(sp));C.lookAt(t);sky.position.copy(C.position);sun.position.copy(t).addScaledVector(sunDir,400);sun.target.position.copy(t)}
function loop(){requestAnimationFrame(loop);if(!box||!box.isConnected||!box.offsetWidth)return;
 const w=box.clientWidth,h=box.clientHeight;if(R.domElement.width!==Math.floor(w*R.getPixelRatio())||R.domElement.height!==Math.floor(h*R.getPixelRatio())){R.setSize(w,h,false);C.aspect=w/h;C.updateProjectionMatrix();if(comp)comp.setSize(w,h)}
 const now=performance.now(),tt=(now-t0)/1000;
 // adaptive quality: if frames run slow, drop ambient occlusion first, then resolution, then shadow size
 if(fL){const dt=now-fL;if(dt<400){fT+=dt;fN++}if(fN>=40){const avg=fT/fN;fN=0;fT=0;if(avg>34&&qStep<3){qStep++;if(qStep===1&&comp){comp=null;gtao=null}else if(qStep<=2){PR=Math.max(.75,PR*.75);R.setPixelRatio(PR)}else{sun.shadow.mapSize.set(1024,1024);if(sun.shadow.map){sun.shadow.map.dispose();sun.shadow.map=null}PR=Math.max(.6,PR*.8);R.setPixelRatio(PR)}}}}fL=now;
 if(anim){const k=Math.min(1,(now-anim.s)/anim.d),e=k<.5?4*k*k*k:1-Math.pow(-2*k+2,3)/2;cam.p.lerpVectors(anim.p0,anim.p1,e);cam.t.lerpVectors(anim.t0,anim.t1,e);if(anim.arc)cam.p.y+=Math.sin(e*Math.PI)*anim.arc;if(k>=1)anim=null}
 if(hero){const a=tt*.04+2.2;cam.t.set(-5,0,-5);cam.p.set(Math.cos(a)*215,115,Math.sin(a)*185)}
 animTex.forEach(a=>{a[0].offset.x=tt*a[1];a[0].offset.y=tt*a[2]});if(fount)fount.rotation.y=0,fount.children.forEach((o,i)=>{o.material.opacity=.5+.08*Math.sin(tt*6+i)});
 place();
 if(mode==='s'&&!hero){R.setScissorTest(true);const sx=Math.round(w*split/100);setMode('b');R.setViewport(0,0,w,h);R.setScissor(0,0,sx,h);R.render(S,C);setMode('a');R.setScissor(sx,0,w-sx,h);R.render(S,C);R.setScissorTest(false)}
 else{setMode(hero?'a':mode);
  const sig=C.position.toArray().map(v=>v.toFixed(3)).join()+C.quaternion.toArray().map(v=>v.toFixed(4)).join()+w+'x'+h;if(sig!==lastSig||drag||anim||hero){lastSig=sig;lastMove=now;ptActive=false}
  if(ptOn&&!hero&&now-lastMove>900&&ptTrace(now))return;
  if(ptLbl)ptLbl.style.display=ptOn&&!hero?'block':'none';if(ptLbl&&ptOn&&!hero&&!ptBusy)ptLbl.textContent='Photo-real render starts when you stop moving';
  if(comp)comp.render();else{R.setViewport(0,0,w,h);R.render(S,C)}}}
// ---------- photo-real mode: progressive path tracing (GI, soft light, true reflections) when the view is still ----------
function ptBuild(){const made=[],hidden=[];const g=new T.Group();
 S.traverseVisible(o=>{if(o.isInstancedMesh){if(!o.userData.exp){const geos=[],m=new T.Matrix4();for(let i=0;i<o.count;i++){o.getMatrixAt(i,m);const q=o.geometry.clone();q.applyMatrix4(m);geos.push(q)}const mg=T.BGU.mergeGeometries(geos);const me=new T.Mesh(mg,o.material);o.userData.exp=me}
  const me=o.userData.exp;me.matrixAutoUpdate=false;o.updateMatrixWorld();me.matrix.copy(o.matrixWorld);g.add(me);hidden.push(o)}});
 hidden.forEach(o=>o.visible=false);sky.visible=false;S.add(g);const env=S.environment,bg=S.background;S.environment=ptEnv;S.background=ptEnv;
 try{if(!pt){pt=new T.WebGLPathTracer(R);pt.textureSize.set(512,512);pt.tiles.set(2,2);pt.bounces=5;pt.transmissiveBounces=6;pt.filterGlossyFactor=.5;pt.minSamples=2;pt.renderDelay=0;pt.fadeDuration=600;pt.renderScale=Math.min(1,1/Math.max(1,R.getPixelRatio()))*1.0;
   pt.rasterizeSceneCallback=()=>{if(comp)comp.render();else R.render(S,C)}}
  pt.setScene(S,C)}catch(e){console.warn('photo-real render off',e);ptOn=false}
 S.remove(g);hidden.forEach(o=>o.visible=true);sky.visible=true;S.environment=env;S.background=bg}
function ptTrace(now){const key=mode;
 if(ptKey!==key){if(!ptBusy){ptBusy=true;if(ptLbl){ptLbl.style.display='block';ptLbl.textContent='Preparing the photo-real render…'}setTimeout(()=>{setMode(mode);ptBuild();ptKey=key;ptBusy=false;ptActive=false},40)}return false}
 if(!pt)return false;
 if(!ptActive){pt.updateCamera();ptActive=true}
 try{pt.renderSample()}catch(e){console.warn(e);ptOn=false;return false}
 if(ptLbl){ptLbl.style.display='block';ptLbl.textContent='Photo-real render · '+Math.floor(pt.samples)+' samples'+(pt.samples<24?' (refining…)':'')}
 return true}
function flyTo(i,instant){const s=STOPS[i];const p1=new T.Vector3(...s[0]),t1=new T.Vector3(...s[1]);yaw=0;pitch=0;zoom=1;shadowFor(i);
 if(instant||cam.p.distanceTo(p1)>380){cam.p.copy(p1);cam.t.copy(t1);anim=null;return}
 anim={s:performance.now(),d:1800,p0:cam.p.clone(),t0:cam.t.clone(),p1,t1,arc:Math.min(60,cam.p.distanceTo(p1)*.25)}}
window.J3D={
 ok:(()=>{try{const c=document.createElement('canvas');return !!(c.getContext('webgl2')||c.getContext('webgl'))}catch(e){return false}})(),
 attach(el){if(!R)init();box=el;el.appendChild(R.domElement);if(!ptLbl){ptLbl=document.createElement('div');ptLbl.style.cssText='position:absolute;right:28px;top:168px;background:rgba(28,84,37,.88);color:#fff;font:600 12px/1 system-ui,sans-serif;padding:7px 10px;border-radius:4px;z-index:3;display:none;cursor:pointer';ptLbl.title='Click to switch the photo-real render on or off';ptLbl.onclick=()=>{ptOn=!ptOn;ptActive=false;ptLbl.textContent=ptOn?'Photo-real render: on':'Photo-real render: off'}}el.appendChild(ptLbl)},
 hero(){hero=true;mode='a';if(sun)shadowFor(1)},
 go(i){const first=stop<0||hero;hero=false;stop=i;flyTo(i,first)},
 view(p,t){hero=false;stop=1;yaw=0;pitch=0;zoom=1;shadowFor(1);cam.p.set(...p);cam.t.set(...t);anim=null},
 mode(m){mode=m},
 split(x){split=x}
};
})();
