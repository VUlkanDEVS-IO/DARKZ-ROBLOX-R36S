export const COURSE = [
  {id:"start",x:0,y:0,z:0,w:16,d:14,color:0x4cba76,theme:"grass"},
  {id:"jump-a",x:0,y:.5,z:15,w:7,d:7,color:0x35b8ad,theme:"mint"},
  {id:"jump-b",x:-5,y:1.2,z:25,w:6,d:6,color:0x35a9dc,theme:"ice"},
  {id:"jump-c",x:0,y:2,z:35,w:7,d:7,color:0x548ee8,theme:"ice"},
  {id:"checkpoint-1",x:0,y:2,z:43,w:12,d:10,color:0x68d65e,theme:"checkpoint"},
  {id:"spinner-a",x:0,y:2,z:55,w:11,d:8,color:0xd6a348,theme:"sand"},
  {id:"jump-d",x:5,y:3,z:66,w:7,d:7,color:0xe18c45,theme:"sand"},
  {id:"spinner-b",x:5,y:3,z:77,w:11,d:8,color:0xd65c55,theme:"lava"},
  {id:"checkpoint-2",x:0,y:4,z:89,w:12,d:10,color:0x68d65e,theme:"checkpoint"},
  {id:"jump-e",x:-5,y:5,z:101,w:7,d:7,color:0x9c79df,theme:"crystal"},
  {id:"jump-f",x:0,y:6,z:112,w:7,d:7,color:0x4cadd0,theme:"crystal"},
  {id:"checkpoint-3",x:0,y:6,z:125,w:14,d:12,color:0x68d65e,theme:"checkpoint"},
  {id:"neon-a",x:5,y:7,z:140,w:7,d:7,color:0x35e0cf,theme:"neon"},
  {id:"neon-b",x:10,y:8,z:153,w:6,d:6,color:0x5a7cff,theme:"neon"},
  {id:"neon-c",x:4,y:9,z:166,w:7,d:7,color:0xc65cff,theme:"neon"},
  {id:"checkpoint-4",x:0,y:9,z:180,w:14,d:12,color:0x68d65e,theme:"checkpoint"},
  {id:"magma-a",x:-6,y:10,z:194,w:7,d:7,color:0xe75b32,theme:"magma"},
  {id:"magma-b",x:-10,y:11,z:207,w:6,d:6,color:0xff8b32,theme:"magma"},
  {id:"magma-c",x:-3,y:12,z:220,w:7,d:7,color:0xd83d4d,theme:"magma"},
  {id:"checkpoint-5",x:0,y:12,z:232,w:14,d:12,color:0x68d65e,theme:"checkpoint"},
  {id:"sky-a",x:5,y:13,z:246,w:7,d:7,color:0x72c9f5,theme:"sky"},
  {id:"sky-b",x:0,y:14,z:260,w:7,d:7,color:0x9bdcff,theme:"sky"},
  {id:"finish",x:0,y:14,z:275,w:20,d:18,color:0xf0c85c,theme:"finish"}
];
const mat=(T,color,roughness=.72,metalness=.04,extra={})=>new T.MeshStandardMaterial({color,roughness,metalness,...extra});
function beveledPlatformGeometry(T,w,d){
 const shape=new T.Shape(),x=w/2,z=d/2,r=Math.min(.42,w*.12,d*.12);
 shape.moveTo(-x+r,-z);shape.lineTo(x-r,-z);shape.quadraticCurveTo(x,-z,x,-z+r);shape.lineTo(x,z-r);shape.quadraticCurveTo(x,z,x-r,z);shape.lineTo(-x+r,z);shape.quadraticCurveTo(-x,z,-x,z-r);shape.lineTo(-x,-z+r);shape.quadraticCurveTo(-x,-z,-x+r,-z);
 const geometry=new T.ExtrudeGeometry(shape,{depth:.72,bevelEnabled:true,bevelSegments:3,steps:1,bevelSize:.12,bevelThickness:.12,curveSegments:5});geometry.rotateX(-Math.PI/2);geometry.computeVertexNormals();return geometry;
}
function texture(T,base,accent){
 const c=document.createElement("canvas");c.width=c.height=256;const x=c.getContext("2d");x.fillStyle=base;x.fillRect(0,0,256,256);
 // Deterministic low-poly speckle/grain: varied surface detail without external image downloads.
 for(let i=0;i<190;i++){const a=Math.sin(i*127.1)*43758.5453,b=Math.sin(i*311.7+17)*24634.6345,px=(a-Math.floor(a))*256,py=(b-Math.floor(b))*256,size=1.5+(i%5)*1.35;x.globalAlpha=.12+(i%4)*.045;x.fillStyle=i%3===0?"#ffffff":accent;if(i%4===0){x.beginPath();x.arc(px,py,size,0,Math.PI*2);x.fill();}else{x.save();x.translate(px,py);x.rotate((i%7)*.31);x.fillRect(-size,-size*.45,size*2,size*.9);x.restore();}}
 x.globalAlpha=1;x.strokeStyle="rgba(255,255,255,.08)";x.lineWidth=1;for(let i=0;i<12;i++){const y=i*23+((i%3)*5);x.beginPath();x.moveTo(0,y);x.lineTo(256,y+((i%2)?2:-2));x.stroke();}
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;return t;
}
function makeTree(T,world,x,z,variant=0){
 const trunk=mat(T,variant%2?0x805235:0x95613d,.94),leaves=[0x42a86a,0x62c879,0x319c72].map(c=>mat(T,c,.92));
 const group=new T.Group();group.position.set(x,0,z);
 const stem=new T.Mesh(new T.CylinderGeometry(.22,.34,2.25,7),trunk);stem.position.y=1.05;stem.castShadow=true;group.add(stem);
 for(let i=0;i<3;i++){const crown=new T.Mesh(new T.IcosahedronGeometry(1.25-i*.12,1),leaves[(variant+i)%3]);crown.position.set(i%2?-.28:.28,2.1+i*.62,0);crown.scale.set(1.05,.95,1.05);crown.rotation.y=i*.8;crown.castShadow=true;group.add(crown);}
 world.add(group);return group;
}
function addScenery(T,world){
 const rockM=[["#667d83","#93a6a0"],["#758c8d","#a7b9ad"],["#526a75","#81939a"]].map(([a,b])=>new T.MeshStandardMaterial({map:texture(T,a,b),roughness:.96}));
 const wood=new T.MeshStandardMaterial({map:texture(T,"#815334","#b17a4b"),roughness:.9}),metal=mat(T,0x344d5a,.42,.55),gold=mat(T,0xffd56b,.24,.48,{emissive:0x8b5714,emissiveIntensity:.55});
 for(const [x,z,v] of [[-12,4,0],[12,3,1],[-13,27,2],[13,31,0],[-12,59,1],[13,73,2],[-13,96,0],[12,111,1],[-9,130,2],[9,132,0]])makeTree(T,world,x,z,v);
 for(let i=0;i<26;i++){const z=-5+i*5.2,x=Math.sin(i*1.73)*17,r=.45+(i%4)*.22;const rock=new T.Mesh(new T.DodecahedronGeometry(r,0),rockM[i%3]);rock.position.set(x,-.18,z);rock.scale.set(1.25,.72,1);rock.rotation.set(i*.23,i*.61,i*.17);rock.castShadow=true;world.add(rock);}
 for(const [z,left,right] of [[-5,-7,7],[48,-7,7],[84,-7,7],[122,-8,8]])for(const x of [left,right]){const rail=new T.Mesh(new T.BoxGeometry(.16,.16,5),wood);rail.position.set(x,.68,z);world.add(rail);for(let j=0;j<3;j++){const post=new T.Mesh(new T.CylinderGeometry(.09,.12,1.25,6),wood);post.position.set(x,.56,z-1.8+j*1.8);world.add(post);}}
 for(const [x,z] of [[-5,10],[5,30],[-5,50],[10,70],[-5,92],[5,116]]){const pole=new T.Mesh(new T.CylinderGeometry(.08,.13,2.8,8),metal);pole.position.set(x,1.4,z);world.add(pole);const lamp=new T.Mesh(new T.SphereGeometry(.27,12,10),mat(T,0xffe8a0,.2,.05,{emissive:0xffbd55,emissiveIntensity:1.8}));lamp.position.set(x,2.9,z);world.add(lamp);const halo=new T.Mesh(new T.TorusGeometry(.43,.045,8,24),gold);halo.position.set(x,2.9,z);halo.rotation.x=Math.PI/2;world.add(halo);}
 const coins=[];for(let i=0;i<10;i++){const z=9+i*11.5,x=(i%2?1:-1)*(2.6+(i%3)*.55),coin=new T.Mesh(new T.CylinderGeometry(.42,.42,.12,16),gold);coin.position.set(x,2.4+(i%3)*.35,z);coin.rotation.x=Math.PI/2;world.add(coin);coins.push(coin);}
 const trophy=new T.Mesh(new T.TorusKnotGeometry(.65,.19,48,8),gold);trophy.position.set(0,8.2,130);world.add(trophy);
 return {coins};
}
function cloud(T,world,x,y,z,s=1){
 const g=new T.Group(),m=new T.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.82,depthWrite:false});
 for(const [a,b,r] of [[0,0,1.5],[1.3,.15,1.15],[-1.2,.05,1.05],[.3,.55,1.1]]){const p=new T.Mesh(new T.SphereGeometry(r,12,9),m);p.position.set(a,b,0);p.scale.set(1.35,.72,1);g.add(p);}
 g.position.set(x,y,z);g.scale.setScalar(s);g.userData={cloud:true,baseX:x,phase:z*.17};world.add(g);return g;
}
function checkpoint(T,world,p){
 const g=new T.Group(),green=mat(T,0x8bff71,.28,.18,{emissive:0x2a9d38,emissiveIntensity:1.25}),dark=mat(T,0x183d2a,.35,.35);
 const base=new T.Mesh(new T.CylinderGeometry(2.15,2.35,.22,32),dark);base.position.set(p.x,p.y+.12,p.z);g.add(base);
 const ring=new T.Mesh(new T.TorusGeometry(1.8,.12,12,48),green);ring.rotation.x=Math.PI/2;ring.position.set(p.x,p.y+.42,p.z);g.add(ring);
 const shape=new T.Shape();
 for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,r=i%2?.48:1.08,x=Math.cos(a)*r,y=Math.sin(a)*r;if(i===0)shape.moveTo(x,y);else shape.lineTo(x,y);}
 shape.closePath();
 const star=new T.Mesh(new T.ExtrudeGeometry(shape,{depth:.2,bevelEnabled:true,bevelSegments:2,steps:1,bevelSize:.04,bevelThickness:.04}),green);
 star.rotation.x=-Math.PI/2;star.position.set(p.x,p.y+1.15,p.z);g.add(star);
 const signCanvas=document.createElement("canvas");signCanvas.width=512;signCanvas.height=128;
 const signCtx=signCanvas.getContext("2d");signCtx.fillStyle="#173b28";signCtx.fillRect(0,0,512,128);
 signCtx.strokeStyle="#8bff71";signCtx.lineWidth=8;signCtx.strokeRect(5,5,502,118);
 signCtx.fillStyle="#c9ffb4";signCtx.font="bold 48px Arial";signCtx.textAlign="center";signCtx.textBaseline="middle";
 signCtx.fillText("★  CHECKPOINT "+(p.id.endsWith("1")?"1":"2"),256,66);
 const signTexture=new T.CanvasTexture(signCanvas);signTexture.colorSpace=T.SRGBColorSpace;
 const sign=new T.Mesh(new T.PlaneGeometry(4.6,1.15),new T.MeshBasicMaterial({map:signTexture,transparent:true,side:T.DoubleSide}));
 sign.position.set(p.x,p.y+3,p.z+2.8);g.add(sign);
 world.add(g);
}
function spinner(T,world,p,id){
 const g=new T.Group(),pivot=new T.Group(),red=mat(T,0xf0443d,.25,.35,{emissive:0x8b1712,emissiveIntensity:.85});
 const beam=new T.Mesh(new T.BoxGeometry(9.4,.34,.58),red);beam.position.y=.72;pivot.add(beam);
 for(const x of [-4.45,4.45]){const orb=new T.Mesh(new T.SphereGeometry(.42,16,12),mat(T,0xffe17a,.2,.3,{emissive:0xff8a2a,emissiveIntensity:1.2}));orb.position.set(x,.72,0);pivot.add(orb);}
 g.add(pivot);const hub=new T.Mesh(new T.CylinderGeometry(.58,.72,.38,20),mat(T,0x303a4a,.3,.6));hub.position.y=.42;g.add(hub);g.position.set(p.x,p.y,p.z);world.add(g);return pivot;
}

function buildSocialIsland(T,world){
 const grass=new T.MeshStandardMaterial({map:texture(T,"#65c978","#9be18c"),roughness:.94}),soil=new T.MeshStandardMaterial({map:texture(T,"#79543d","#a97750"),roughness:.98}),stone=new T.MeshStandardMaterial({map:texture(T,"#637b79","#8ca09a"),roughness:.92}),wood=new T.MeshStandardMaterial({map:texture(T,"#815334","#b17a4b"),roughness:.9}),leaf=[0x48ad65,0x70c96e,0x329c70].map(c=>mat(T,c,.9));
 // Broad floating island beneath the spawn platform, with layered beveled rock.
 const base=new T.Mesh(new T.CylinderGeometry(15.1,9.2,4.2,24,2),soil);base.position.set(0,-2.335,0);base.scale.z=.9;base.castShadow=true;world.add(base);
 const turf=new T.Mesh(new T.CylinderGeometry(15.35,15.05,.5,24),grass);turf.position.set(0,-.235,0);turf.scale.z=.9;turf.receiveShadow=true;world.add(turf);
 for(let i=0;i<12;i++){const a=i*Math.PI/6;const rock=new T.Mesh(new T.DodecahedronGeometry(2.3+(i%3)*.35,0),stone);rock.position.set(Math.cos(a)*8.7,-2.5,Math.sin(a)*7.2);rock.scale.set(1,.75,1.1);rock.rotation.y=a;world.add(rock);}
 // Low-poly trees around the social plaza perimeter.
 for(const [x,z] of [[-8,-5],[8,-5],[-9,4],[9,4],[-5,8],[5,8]]){const trunk=new T.Mesh(new T.CylinderGeometry(.22,.34,2.2,6),wood);trunk.position.set(x,1.05,z);world.add(trunk);for(let k=0;k<3;k++){const crown=new T.Mesh(new T.ConeGeometry(1.35-k*.16,2.1,7),leaf[(k+Math.round(x+z))%3<0?0:(k+Math.round(x+z))%3]);crown.position.set(x,2.25+k*.78,z);world.add(crown);}}
 // Warm lantern poles.
 for(const [x,z] of [[-10,0],[10,0],[0,-9],[0,9]]){const pole=new T.Mesh(new T.CylinderGeometry(.09,.13,3.4,8),wood);pole.position.set(x,1.7,z);world.add(pole);const lamp=new T.Mesh(new T.SphereGeometry(.32,12,10),mat(T,0xffed9b,.25,.05,{emissive:0xffcf63,emissiveIntensity:1.6}));lamp.position.set(x,3.55,z);world.add(lamp);const light=new T.PointLight(0xffd98b,.65,8);light.position.copy(lamp.position);world.add(light);}
 // Four glowing queue pads with world-space floating count labels.
 const pads=[];
 for(let i=0;i<4;i++){const x=(i%2?1:-1)*3.5,z=(i<2?-3.4:3.4);const group=new T.Group();group.position.set(x,-.13,z);const basePad=new T.Mesh(new T.BoxGeometry(3.25,.16,3.0),mat(T,0x183e39,.38,.25));basePad.position.y=.08;group.add(basePad);const rim=new T.Mesh(new T.BoxGeometry(3.38,.12,3.13),mat(T,0x8dffb4,.25,.25,{emissive:0x20d77a,emissiveIntensity:1.25}));rim.position.y=.03;group.add(rim);const top=new T.Mesh(new T.BoxGeometry(3.08,.08,2.83),mat(T,0x2caa72,.34,.12,{emissive:0x126b48,emissiveIntensity:.35}));top.position.y=.18;group.add(top);
 const c=document.createElement("canvas");c.width=512;c.height=160;const ctx=c.getContext("2d");ctx.fillStyle="#10392c";ctx.fillRect(0,0,512,160);ctx.strokeStyle="#9cffc0";ctx.lineWidth=8;ctx.strokeRect(5,5,502,150);ctx.fillStyle="#eaffef";ctx.font="bold 58px Arial";ctx.textAlign="center";ctx.fillText("0 / 4",256,70);ctx.font="bold 24px Arial";ctx.fillStyle="#a9efc2";ctx.fillText("PISAR PARA ENTRAR",256,118);const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;const label=new T.Sprite(new T.SpriteMaterial({map:tex,transparent:true,depthTest:true,depthWrite:false}));label.position.set(0,2.25,0);label.scale.set(1.8,.56,1);group.add(label);group.userData={padIndex:i,label,count:0};world.add(group);pads.push(group);}
 return pads;
}

export function buildObbyWorld(T,world){
 const skyCanvas=document.createElement("canvas");skyCanvas.width=2;skyCanvas.height=256;const skyCtx=skyCanvas.getContext("2d");const skyGradient=skyCtx.createLinearGradient(0,0,0,256);skyGradient.addColorStop(0,"#4d9bd8");skyGradient.addColorStop(.48,"#9bd8ef");skyGradient.addColorStop(1,"#e2f5df");skyCtx.fillStyle=skyGradient;skyCtx.fillRect(0,0,2,256);const skyTexture=new T.CanvasTexture(skyCanvas);skyTexture.colorSpace=T.SRGBColorSpace;const sky=new T.Mesh(new T.SphereGeometry(420,32,20),new T.MeshBasicMaterial({map:skyTexture,side:T.BackSide,depthWrite:false}));world.add(sky);
 const sun=new T.Mesh(new T.SphereGeometry(8,20,16),new T.MeshBasicMaterial({color:0xfff1bd}));sun.position.set(-85,105,115);world.add(sun);
 const clouds=[];for(let i=0;i<30;i++)clouds.push(cloud(T,world,Math.sin(i*2.17)*48,12+(i%5)*5,-18+i*10,1.8+(i%3)*.35));
 const island=mat(T,0x315c69,.9);for(let i=0;i<16;i++){const x=Math.sin(i*2.4)*35,z=-15+i*10;const rock=new T.Mesh(new T.DodecahedronGeometry(5+(i%3),1),island);rock.position.set(x,-8,z);rock.scale.set(1.1,1.8+(i%4)*.18,1.05);rock.rotation.set(i*.19,i*.43,i*.27);world.add(rock);const cap=new T.Mesh(new T.CylinderGeometry(4.2+(i%3),3.6+(i%3),1.1,7),mat(T,0x4e9a78));cap.position.set(x,-2.5,z);world.add(cap);}
 const lava=new T.Mesh(new T.PlaneGeometry(360,340),mat(T,0x160d2d,.5,.2,{emissive:0x34104e,emissiveIntensity:.32}));lava.rotation.x=-Math.PI/2;lava.position.set(0,-11,135);world.add(lava);const voidRing=new T.Mesh(new T.TorusGeometry(22,.32,10,80),mat(T,0x8c43c7,.24,.4,{emissive:0x6b24b0,emissiveIntensity:1.3}));voidRing.rotation.x=Math.PI/2;voidRing.position.set(0,-10.6,135);world.add(voidRing);
 const palette={grass:["#65bd76","#79cf82"],mint:["#38b9a7","#65d9c5"],ice:["#4c9dd1","#75c5e7"],checkpoint:["#3eaa55","#73d76a"],sand:["#c58a45","#e4b76b"],lava:["#b94b45","#e86b54"],crystal:["#7560ba","#a48be5"],neon:["#25265f","#5e56e8"],magma:["#7d241e","#ef633b"],sky:["#69bfe9","#c5eeff"],finish:["#d9ad45","#f4d879"]};
 for(const p of COURSE){const colors=palette[p.theme],top=texture(T,colors[0],colors[1]);const m=new T.Mesh(beveledPlatformGeometry(T,p.w,p.d),[mat(T,p.color),new T.MeshStandardMaterial({map:top,roughness:.84})]);m.position.set(p.x,p.y-.84,p.z);m.castShadow=true;m.receiveShadow=true;m.userData.platform=p.id;m.userData.cameraCollision=true;world.add(m);
 const trim=new T.Mesh(new T.BoxGeometry(p.w+.18,.16,p.d+.18),mat(T,0x26394a,.38,.35));trim.position.set(p.x,p.y-.91,p.z);world.add(trim);
 const studMat=mat(T,0xffffff,.32,.25,{emissive:p.color,emissiveIntensity:.18});for(const sx of [-1,1])for(const sz of [-1,1]){const stud=new T.Mesh(new T.BoxGeometry(.2,.18,.2),studMat);stud.position.set(p.x+sx*(p.w/2-.22),p.y+.08,p.z+sz*(p.d/2-.22));world.add(stud);}
 if(p.theme==="checkpoint")checkpoint(T,world,p);
 if(p.theme==="finish"){const gold=mat(T,0xffdc77,.24,.4,{emissive:0x99631a,emissiveIntensity:.65});for(const x of [-6.1,6.1]){const post=new T.Mesh(new T.BoxGeometry(.7,6,.7),gold);post.position.set(p.x+x,p.y+3,p.z+2);world.add(post);const cap=new T.Mesh(new T.SphereGeometry(.52,16,12),gold);cap.position.set(p.x+x,p.y+6.2,p.z+2);world.add(cap);}const lintel=new T.Mesh(new T.BoxGeometry(13,.72,.8),gold);lintel.position.set(p.x,p.y+6,p.z+2);world.add(lintel);const portal=new T.Mesh(new T.TorusGeometry(2.5,.22,12,48),mat(T,0xffefad,.2,.3,{emissive:0xffad32,emissiveIntensity:1.6}));portal.position.set(p.x,p.y+3.3,p.z+2);world.add(portal);const trophy=new T.Mesh(new T.TorusKnotGeometry(.72,.22,80,12),gold);trophy.position.set(p.x,p.y+8,p.z+2);world.add(trophy);}
 }
 const lasers=[];
 for(const l of [{x:0,y:3.18,z:35,half:3.25},{x:5,y:4.18,z:66,half:3.25},{x:10,y:8.05,z:153,half:2.65},{x:-10,y:12.05,z:207,half:2.65}]){const gate=new T.Group();gate.position.set(l.x,l.y,l.z);const beam=new T.Mesh(new T.BoxGeometry(l.half*2,.13,.13),mat(T,0xff254f,.22,.25,{emissive:0xff1749,emissiveIntensity:2.4}));gate.add(beam);for(const x of [-l.half,l.half]){const emitter=new T.Mesh(new T.CylinderGeometry(.18,.18,.42,12),mat(T,0x1b2538,.3,.5));emitter.position.set(x,0,0);gate.add(emitter);}const glow=new T.PointLight(0xff1749,1.5,5);gate.add(glow);world.add(gate);lasers.push({group:gate,light:glow});}
 const zoneTitles=[[0,5,"FLORESTA DE SPAWN","#d9ffe1"],[0,32,"ILHAS DE GELO","#d8f5ff"],[5,70,"DESERTO E LAVA","#ffe0ad"],[5,150,"CIDADE NEON","#d9d6ff"],[-6,207,"FORJA DE MAGMA","#ffd2bd"],[0,260,"ILHAS DO CÉU","#e7f8ff"]];
 for(const [x,z,label,color] of zoneTitles){const c=document.createElement("canvas");c.width=768;c.height=144;const ctx=c.getContext("2d");ctx.fillStyle="rgba(10,20,35,.82)";ctx.fillRect(0,0,768,144);ctx.strokeStyle=color;ctx.lineWidth=7;ctx.strokeRect(5,5,758,134);ctx.fillStyle=color;ctx.font="bold 54px Arial";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(label,384,74);const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;const sprite=new T.Sprite(new T.SpriteMaterial({map:tex,transparent:true,depthWrite:false}));sprite.position.set(x, z<10?5:COURSE.find(p=>Math.abs(p.z-z)<10)?.y+5||18,z);sprite.scale.set(10,1.9,1);world.add(sprite);}
 const socialPads=buildSocialIsland(T,world);
 const scenery=addScenery(T,world);
 let savedCoins=[];try{savedCoins=JSON.parse(localStorage.getItem("darkz.obby.collected")||"[]");}catch{}const collectedCoinIds=new Set(savedCoins.filter(Number.isInteger));scenery.coins.forEach((coin,i)=>{coin.userData.collectibleId=i;coin.userData.collected=collectedCoinIds.has(i);coin.visible=!coin.userData.collected;});
 const spinners=[spinner(T,world,COURSE.find(p=>p.id==="spinner-a"),"spinner-a"),spinner(T,world,COURSE.find(p=>p.id==="spinner-b"),"spinner-b"),spinner(T,world,{x:-6,y:10,z:194},"spinner-c")];
 for(let i=0;i<12;i++){const crystal=new T.Mesh(new T.OctahedronGeometry(.55+(i%3)*.2),mat(T,0x9deaff,.2,.25,{emissive:0x3d9ac4,emissiveIntensity:.8}));crystal.position.set(Math.sin(i*2.2)*18,5+(i%4)*2,8+i*9);world.add(crystal);}
 return {spinners,clouds,socialPads,lasers,scenery,collectedCoinIds,collectedCoins:collectedCoinIds.size,checkpointStates:new Map(),checkpointBursts:[],_world:world,_three:T};
}
export function updateObbyWorld(worldState,elapsed,playerPosition=null,spinnerTime=elapsed){
 worldState.spinners[0].rotation.y=spinnerTime*1.65;worldState.spinners[1].rotation.y=-spinnerTime*1.35;if(worldState.spinners[2])worldState.spinners[2].rotation.y=spinnerTime*1.2;
 for(const laser of worldState.lasers||[]){const pulse=.68+.32*(.5+.5*Math.sin(elapsed*4));laser.light.intensity=1.1+pulse*1.3;laser.group.children[0].material.emissiveIntensity=1.4+pulse*1.8;}
 for(let i=0;i<worldState.clouds.length;i++){const cloud=worldState.clouds[i];cloud.position.x=cloud.userData.baseX+Math.sin(elapsed*.045+cloud.userData.phase)*1.15;}
 for(let i=0;i<(worldState.scenery?.coins?.length||0);i++){const coin=worldState.scenery.coins[i];if(playerPosition&&!coin.userData.collected){const horizontal=Math.hypot(playerPosition.x-coin.position.x,playerPosition.z-coin.position.z);const vertical=Math.abs(playerPosition.y+1.6-coin.position.y);if(horizontal<1.35&&vertical<1.05){coin.userData.collected=true;coin.visible=false;worldState.collectedCoinIds.add(i);worldState.collectedCoins++;}}if(!coin.userData.collected){coin.rotation.y=elapsed*1.7+i*.7;coin.position.y=2.4+(i%3)*.35+Math.sin(elapsed*2+i)*.13;}}
 if(playerPosition){for(const p of COURSE.filter(item=>item.theme==="checkpoint")){const near=Math.abs(playerPosition.x-p.x)<3.2&&Math.abs(playerPosition.z-p.z)<3.2&&playerPosition.y>=p.y-.1;const was=worldState.checkpointStates.get(p.id)===true;if(near&&!was){worldState.checkpointStates.set(p.id,true);worldState.checkpointBursts.push({x:p.x,y:p.y+1.1,z:p.z,started:elapsed});}else if(!near&&playerPosition.z<p.z-4)worldState.checkpointStates.set(p.id,false);}}
 const active=[];for(const burst of worldState.checkpointBursts){const age=elapsed-burst.started;if(age>1.15){if(burst.object){worldState._world.remove(burst.object);burst.geometry.dispose();burst.material.dispose();}continue;}if(!burst.points){burst.points=[];for(let i=0;i<18;i++){const a=i*Math.PI*2/18,r=.35+(i%4)*.12;burst.points.push({x:burst.x+Math.cos(a)*r,y:burst.y+.2+(i%5)*.12,z:burst.z+Math.sin(a)*r});}burst.geometry=new worldState._three.BufferGeometry();burst.geometry.setFromPoints(burst.points.map(v=>new worldState._three.Vector3(v.x-burst.x,v.y-burst.y,v.z-burst.z)));burst.material=new worldState._three.PointsMaterial({color:0x9cff83,size:.22,transparent:true,opacity:.95,depthWrite:false});burst.object=new worldState._three.Points(burst.geometry,burst.material);burst.object.position.set(burst.x,burst.y,burst.z);worldState._world.add(burst.object);}burst.material.opacity=Math.max(0,1-age/1.15);burst.object.scale.setScalar(1+age*2.2);active.push(burst);}worldState.checkpointBursts=active;
}


