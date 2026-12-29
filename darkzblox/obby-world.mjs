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
  {id:"finish",x:0,y:6,z:125,w:18,d:16,color:0xf0c85c,theme:"finish"}
];
const mat=(T,color,roughness=.72,metalness=.04,extra={})=>new T.MeshStandardMaterial({color,roughness,metalness,...extra});
function texture(T,base,accent){
 const c=document.createElement("canvas");c.width=c.height=256;const x=c.getContext("2d");x.fillStyle=base;x.fillRect(0,0,256,256);x.fillStyle=accent;
 for(let y=0;y<256;y+=32)for(let z=0;z<256;z+=32)if(((y+z)/32)%2===0)x.fillRect(z+2,y+2,28,28);
 x.strokeStyle="rgba(255,255,255,.13)";x.lineWidth=2;for(let i=0;i<=256;i+=32){x.beginPath();x.moveTo(i,0);x.lineTo(i,256);x.stroke();x.beginPath();x.moveTo(0,i);x.lineTo(256,i);x.stroke();}
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;return t;
}
function cloud(T,world,x,y,z,s=1){
 const g=new T.Group(),m=mat(T,0xffffff,.98,0,{transparent:true,opacity:.88});
 for(const [a,b,r] of [[0,0,1.5],[1.3,.15,1.15],[-1.2,.05,1.05],[.3,.55,1.1]]){const p=new T.Mesh(new T.SphereGeometry(r,12,9),m);p.position.set(a,b,0);p.scale.set(1.35,.72,1);g.add(p);}
 g.position.set(x,y,z);g.scale.setScalar(s);g.userData.cloud=true;world.add(g);return g;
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
export function buildObbyWorld(T,world){
 const sky=new T.Mesh(new T.SphereGeometry(420,32,20),new T.MeshBasicMaterial({color:0x68b9ed,side:T.BackSide}));world.add(sky);
 const sun=new T.Mesh(new T.SphereGeometry(8,20,16),new T.MeshBasicMaterial({color:0xfff1bd}));sun.position.set(-85,105,115);world.add(sun);
 const clouds=[];for(let i=0;i<18;i++)clouds.push(cloud(T,world,Math.sin(i*2.17)*42,12+(i%4)*4,-18+i*9,1.8+(i%3)*.35));
 const island=mat(T,0x315c69,.9);for(let i=0;i<16;i++){const x=Math.sin(i*2.4)*35,z=-15+i*10;const rock=new T.Mesh(new T.DodecahedronGeometry(5+(i%3),1),island);rock.position.set(x,-8,z);rock.scale.set(1.1,1.8+(i%4)*.18,1.05);rock.rotation.set(i*.19,i*.43,i*.27);world.add(rock);const cap=new T.Mesh(new T.CylinderGeometry(4.2+(i%3),3.6+(i%3),1.1,7),mat(T,0x4e9a78));cap.position.set(x,-2.5,z);world.add(cap);}
 const lava=new T.Mesh(new T.PlaneGeometry(260,220),mat(T,0x45202b,.5,.2,{emissive:0x5c1720,emissiveIntensity:.45}));lava.rotation.x=-Math.PI/2;lava.position.set(0,-14,60);world.add(lava);
 const palette={grass:["#65bd76","#79cf82"],mint:["#38b9a7","#65d9c5"],ice:["#4c9dd1","#75c5e7"],checkpoint:["#3eaa55","#73d76a"],sand:["#c58a45","#e4b76b"],lava:["#b94b45","#e86b54"],crystal:["#7560ba","#a48be5"],finish:["#d9ad45","#f4d879"]};
 for(const p of COURSE){const colors=palette[p.theme],top=texture(T,colors[0],colors[1]);const m=new T.Mesh(new T.BoxGeometry(p.w,1,p.d),[mat(T,p.color),mat(T,p.color),new T.MeshStandardMaterial({map:top,roughness:.84}),mat(T,p.color),mat(T,p.color),mat(T,p.color)]);m.position.set(p.x,p.y-.5,p.z);m.castShadow=true;m.receiveShadow=true;m.userData.platform=p.id;world.add(m);
 const trim=new T.Mesh(new T.BoxGeometry(p.w+.18,.16,p.d+.18),mat(T,0x26394a,.38,.35));trim.position.set(p.x,p.y-.91,p.z);world.add(trim);
 const studMat=mat(T,0xffffff,.32,.25,{emissive:p.color,emissiveIntensity:.18});for(const sx of [-1,1])for(const sz of [-1,1]){const stud=new T.Mesh(new T.BoxGeometry(.2,.18,.2),studMat);stud.position.set(p.x+sx*(p.w/2-.22),p.y+.08,p.z+sz*(p.d/2-.22));world.add(stud);}
 if(p.theme==="checkpoint")checkpoint(T,world,p);
 if(p.theme==="finish"){const gold=mat(T,0xffdc77,.24,.4,{emissive:0x99631a,emissiveIntensity:.65});for(const x of [-6.1,6.1]){const post=new T.Mesh(new T.BoxGeometry(.7,6,.7),gold);post.position.set(p.x+x,p.y+3,p.z+2);world.add(post);const cap=new T.Mesh(new T.SphereGeometry(.52,16,12),gold);cap.position.set(p.x+x,p.y+6.2,p.z+2);world.add(cap);}const lintel=new T.Mesh(new T.BoxGeometry(13,.72,.8),gold);lintel.position.set(p.x,p.y+6,p.z+2);world.add(lintel);const portal=new T.Mesh(new T.TorusGeometry(2.5,.22,12,48),mat(T,0xffefad,.2,.3,{emissive:0xffad32,emissiveIntensity:1.6}));portal.position.set(p.x,p.y+3.3,p.z+2);world.add(portal);const trophy=new T.Mesh(new T.TorusKnotGeometry(.72,.22,80,12),gold);trophy.position.set(p.x,p.y+8,p.z+2);world.add(trophy);}
 }
 const spinners=[spinner(T,world,COURSE.find(p=>p.id==="spinner-a"),"spinner-a"),spinner(T,world,COURSE.find(p=>p.id==="spinner-b"),"spinner-b")];
 for(let i=0;i<12;i++){const crystal=new T.Mesh(new T.OctahedronGeometry(.55+(i%3)*.2),mat(T,0x9deaff,.2,.25,{emissive:0x3d9ac4,emissiveIntensity:.8}));crystal.position.set(Math.sin(i*2.2)*18,5+(i%4)*2,8+i*9);world.add(crystal);}
 return {spinners,clouds};
}
export function updateObbyWorld(worldState,elapsed){worldState.spinners[0].rotation.y=elapsed*1.65;worldState.spinners[1].rotation.y=-elapsed*1.35;for(let i=0;i<worldState.clouds.length;i++)worldState.clouds[i].position.x+=Math.sin(elapsed*.06+i)*.0008;}


