export async function loadObbyAssets(THREE,GLTFLoader,world,lowPower){
 const loader=new GLTFLoader(),cache=new Map();
 const placements=[["tree_pine",-6,-3,4.8],["tree_oak",6,-3,4.3],["tree_pine",-12,59,4.7],["tree_oak",12,73,4.2],["tree_pine",-12,96,4.8],["tree_oak",11,111,4.2],["rock_large",-7,20,1.7],["rock_medium",8,29,1.4],["rock_large",9,58,1.6],["rock_medium",-9,78,1.35],["rock_large",8,104,1.5],["rock_medium",-8,119,1.3],["tree_pine",-13,153,4.8],["tree_oak",13,166,4.3],["rock_large",-9,194,1.7],["rock_medium",10,207,1.4],["tree_pine",-12,246,4.8],["tree_oak",12,260,4.3]];
 for(const [name,x,z,height] of placements){
  try{
   let source=cache.get(name);
   if(!source){source=(await loader.loadAsync("./assets/obby/"+name+".glb")).scene;cache.set(name,source);}
   const model=source.clone(true);model.updateMatrixWorld(true);
   const bounds=new THREE.Box3().setFromObject(model),size=bounds.getSize(new THREE.Vector3());
   model.scale.setScalar(height/Math.max(.001,size.y));model.updateMatrixWorld(true);
   const fitted=new THREE.Box3().setFromObject(model);model.position.set(x,-fitted.min.y,z);
   model.traverse(o=>{if(o.isMesh){o.castShadow=!lowPower;o.receiveShadow=true;}});
   model.userData.assetSource="Kenney Nature Kit CC0";world.add(model);
  }catch(error){console.warn("[DARKZ OBBY] Optional scenery model failed:",name,error.message);}
 }
}
