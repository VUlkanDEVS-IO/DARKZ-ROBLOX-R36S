let audioContext=null;
export function playObbySound(kind){
 try{
  const Audio=globalThis.AudioContext||globalThis.webkitAudioContext;if(!Audio)return;
  audioContext||=new Audio();if(audioContext.state==="suspended")void audioContext.resume();
  const ctx=audioContext,now=ctx.currentTime,gain=ctx.createGain();gain.gain.setValueAtTime(.0001,now);gain.connect(ctx.destination);
  const tones={jump:[[260,.055],[390,.09]],land:[[115,.07],[82,.08]],checkpoint:[[523,.08],[659,.09],[784,.16]],coin:[[880,.045],[1175,.08]],laser:[[170,.08],[90,.16]],death:[[240,.12],[180,.2],[115,.3]],click:[[660,.025],[880,.035]]}[kind]||[[440,.06]];
  gain.gain.exponentialRampToValueAtTime(kind==="death"?.22:.12,now+.012);
  gain.gain.exponentialRampToValueAtTime(.0001,now+tones.reduce((a,t)=>a+t[1],0)+.08);
  let cursor=now;
  for(const [hz,duration] of tones){const osc=ctx.createOscillator(),env=ctx.createGain();osc.type=kind==="death"?"triangle":"sine";osc.frequency.setValueAtTime(hz,cursor);if(kind==="death")osc.frequency.exponentialRampToValueAtTime(Math.max(45,hz*.58),cursor+duration);env.gain.setValueAtTime(.0001,cursor);env.gain.exponentialRampToValueAtTime(1,cursor+.008);env.gain.exponentialRampToValueAtTime(.0001,cursor+duration);osc.connect(env);env.connect(gain);osc.start(cursor);osc.stop(cursor+duration+.02);cursor+=duration*.78;}
 }catch{}
}
export function createDeathEffect(THREE,layer,root){
 if(!root||root.userData.deathEffectActive)return;
 root.userData.deathEffectActive=true;playObbySound("death");
 const o=root.position.clone(),pieces=[],palette=[0x4d7c6b,0xf0c79b,0xb9824c,0x334a62,0x6e91a4];
 const specs=[[0,1.15,0,.55,.72,.38],[0,2.05,0,.48,.48,.48],[-.55,1.2,0,.28,.78,.3],[.55,1.2,0,.28,.78,.3],[-.23,.42,0,.3,.75,.34],[.23,.42,0,.3,.75,.34]];
 for(let i=0;i<specs.length;i++){const [x,y,z,w,h,d]=specs[i],m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshStandardMaterial({color:palette[i%palette.length],roughness:.65}));m.position.set(o.x+x,o.y+y,o.z+z);m.rotation.set(Math.random()*.4,Math.random()*Math.PI,Math.random()*.4);m.userData.velocity=new THREE.Vector3((Math.random()-.5)*5,2+Math.random()*4,(Math.random()-.5)*5);m.userData.spin=new THREE.Vector3(Math.random()*7,Math.random()*7,Math.random()*7);m.userData.age=0;layer.add(m);pieces.push(m);}
 if(root.userData.visual)root.userData.visual.visible=false;
 if(root.userData.placeholder)root.userData.placeholder.visible=false;
 root.userData.debris=pieces;root.userData.deathUntil=performance.now()+950;
}
export function updateDeathEffects(THREE,layer,players,dt){
 for(const r of players.values()){const root=r.root,pieces=root.userData.debris;if(!pieces?.length)continue;
  for(let i=pieces.length-1;i>=0;i--){const p=pieces[i];p.userData.age+=dt;p.userData.velocity.y-=13*dt;p.position.addScaledVector(p.userData.velocity,dt);p.rotation.x+=p.userData.spin.x*dt;p.rotation.y+=p.userData.spin.y*dt;p.rotation.z+=p.userData.spin.z*dt;p.userData.velocity.multiplyScalar(Math.max(0,1-dt*.45));if(p.userData.age>.72){p.material.transparent=true;p.material.opacity=Math.max(0,1-(p.userData.age-.72)/.22);}if(p.userData.age>.94){layer.remove(p);p.geometry.dispose();p.material.dispose();pieces.splice(i,1);}}
  if(performance.now()>=root.userData.deathUntil){if(root.userData.visual)root.userData.visual.visible=true;if(root.userData.placeholder)root.userData.placeholder.visible=true;root.userData.deathEffectActive=false;root.userData.debris=null;}
 }
}
