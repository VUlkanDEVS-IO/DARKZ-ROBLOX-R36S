export const OBBY_SLUG = "darkz-obby";
export const OBBY_PROJECT_ID = "00000000-0000-4000-8000-000000000001";
export const OBBY_SPAWN = Object.freeze({ x: 0, y: 0, z: 0 });
export const OBBY_WALK_SPEED = 8.5;
export const OBBY_RUN_SPEED = 13.5;
export const OBBY_JUMP_SPEED = 8;
export const OBBY_GRAVITY = 20;
export const OBBY_GROUND_ACCELERATION = 56;
export const OBBY_GROUND_DECELERATION = 68;
export const OBBY_PLAYER_RADIUS = .52;
export const OBBY_VOID_DEATH_Y = -8;
export const OBBY_LASERS = Object.freeze([{x:0,y:3.18,z:35,half:3.25},{x:5,y:4.18,z:66,half:3.25},{x:10,y:8.05,z:153,half:2.65},{x:-10,y:12.05,z:207,half:2.65}]);
export const OBBY_PLATFORMS = Object.freeze([
  {id:"start",x:0,y:0,z:0,w:16,d:14},
  {id:"jump-a",x:0,y:.5,z:15,w:7,d:7},
  {id:"jump-b",x:-5,y:1.2,z:25,w:6,d:6},
  {id:"jump-c",x:0,y:2,z:35,w:7,d:7},
  {id:"checkpoint-1",x:0,y:2,z:43,w:12,d:10},
  {id:"spinner-a",x:0,y:2,z:55,w:11,d:8},
  {id:"jump-d",x:5,y:3,z:66,w:7,d:7},
  {id:"spinner-b",x:5,y:3,z:77,w:11,d:8},
  {id:"checkpoint-2",x:0,y:4,z:89,w:12,d:10},
  {id:"jump-e",x:-5,y:5,z:101,w:7,d:7},
  {id:"jump-f",x:0,y:6,z:112,w:7,d:7},
  {id:"checkpoint-3",x:0,y:6,z:125,w:14,d:12},
  {id:"neon-a",x:5,y:7,z:140,w:7,d:7},
  {id:"neon-b",x:10,y:8,z:153,w:6,d:6},
  {id:"neon-c",x:4,y:9,z:166,w:7,d:7},
  {id:"checkpoint-4",x:0,y:9,z:180,w:14,d:12},
  {id:"magma-a",x:-6,y:10,z:194,w:7,d:7},
  {id:"magma-b",x:-10,y:11,z:207,w:6,d:6},
  {id:"magma-c",x:-3,y:12,z:220,w:7,d:7},
  {id:"checkpoint-5",x:0,y:12,z:232,w:14,d:12},
  {id:"sky-a",x:5,y:13,z:246,w:7,d:7},
  {id:"sky-b",x:0,y:14,z:260,w:7,d:7},
  {id:"finish",x:0,y:14,z:275,w:20,d:18},
]);
const CHECKPOINTS = OBBY_PLATFORMS.filter(p=>p.id.startsWith("checkpoint-"));
const SPINNERS = [
  {x:0,y:2,z:55,half:4.7,speed:1.65},
  {x:5,y:3,z:77,half:4.7,speed:-1.35},
  {x:-6,y:10,z:194,half:4.7,speed:1.2},
];
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
function approach(current,target,maxDelta){
  if(current<target)return Math.min(target,current+maxDelta);
  return Math.max(target,current-maxDelta);
}
function inside(x,z,p,margin=OBBY_PLAYER_RADIUS){
  return Math.abs(x-p.x)<=p.w/2-margin&&Math.abs(z-p.z)<=p.d/2-margin;
}
function distanceToSegment(px,pz,ax,az,bx,bz){
  const dx=bx-ax,dz=bz-az,len=dx*dx+dz*dz;
  const t=len?clamp(((px-ax)*dx+(pz-az)*dz)/len,0,1):0;
  return Math.hypot(px-(ax+t*dx),pz-(az+t*dz));
}
function hitLaser(player){return OBBY_LASERS.some(l=>Math.abs(player.position.z-l.z)<.48&&Math.abs(player.position.x-l.x)<l.half&&Math.abs(player.position.y+1.05-l.y)<.68);}
function hitSpinner(player,nowMs){
  for(const spinner of SPINNERS){
    if(Math.abs(player.position.y-spinner.y)>.95)continue;
    const a=nowMs/1000*spinner.speed,dx=Math.cos(a)*spinner.half,dz=Math.sin(a)*spinner.half;
    if(distanceToSegment(player.position.x,player.position.z,spinner.x-dx,spinner.z-dz,spinner.x+dx,spinner.z+dz)<.72)return true;
  }
  return false;
}
function respawn(player){player.deathCount=(Number(player.deathCount)||0)+1;
  const spawn=player.checkpoint?CHECKPOINTS[player.checkpoint-1]:OBBY_PLATFORMS[0];
  player.position={x:spawn.x,y:spawn.y,z:spawn.z};
  player.velocityX=player.velocityZ=player.velocityY=0;
  player.grounded=true;
}
export function createObbyPlayer(userId,username,now=Date.now()){
  return {userId,username,ready:false,position:{...OBBY_SPAWN},velocityX:0,velocityZ:0,velocityY:0,grounded:true,checkpoint:0,completed:false,deathCount:0,joinedAt:now,lastInputAt:now,rateWindowStart:0,rateCount:0};
}
export function applyObbyInput(player,input,nowMs){
  const elapsed=clamp((nowMs-Number(player.lastInputAt||nowMs))/1000,0,.05);
  const axisX=clamp(Number(input.axisX)||0,-1,1),axisZ=clamp(Number(input.axisZ)||0,-1,1);
  const magnitude=Math.hypot(axisX,axisZ),inputMagnitude=Math.min(1,magnitude);
  const targetSpeed=inputMagnitude*(input.sprint===true?OBBY_RUN_SPEED:OBBY_WALK_SPEED);
  const previous=player.position||{...OBBY_SPAWN};
  const previousVelocityX=Number(player.velocityX)||0,previousVelocityZ=Number(player.velocityZ)||0;
  const currentSpeed=Math.hypot(previousVelocityX,previousVelocityZ);
  const rate=targetSpeed>currentSpeed?OBBY_GROUND_ACCELERATION:OBBY_GROUND_DECELERATION;
  const speed=approach(currentSpeed,targetSpeed,rate*elapsed);
  // Keep steering responsive: acceleration changes speed, not the character's turning radius.
  const directionX=inputMagnitude>.01?axisX/magnitude:(currentSpeed>.001?previousVelocityX/currentSpeed:0);
  const directionZ=inputMagnitude>.01?axisZ/magnitude:(currentSpeed>.001?previousVelocityZ/currentSpeed:0);
  const velocityX=directionX*speed,velocityZ=directionZ*speed;
  const next={x:previous.x+velocityX*elapsed,y:previous.y,z:previous.z+velocityZ*elapsed};
  const wasGrounded=player.grounded===true;
  let vy=Number(player.velocityY||0);
  if(input.jump===true&&wasGrounded){vy=OBBY_JUMP_SPEED;player.grounded=false;}
  if(!wasGrounded||input.jump===true)vy=Math.max(-32,vy-OBBY_GRAVITY*elapsed);
  else vy=0;
  next.y=previous.y+vy*elapsed;

  let landed=null,landingX=next.x,landingZ=next.z;
  for(const platform of OBBY_PLATFORMS){
    const supported=wasGrounded&&input.jump!==true&&Math.abs(previous.y-platform.y)<=.03&&inside(next.x,next.z,platform);
    if(supported){
      landed=platform;landingX=next.x;landingZ=next.z;break;
    }
    if(vy<=0&&previous.y>=platform.y-.03&&next.y<=platform.y){
      const verticalTravel=previous.y-next.y;
      const t=verticalTravel>1e-6?clamp((previous.y-platform.y)/verticalTravel,0,1):1;
      const crossingX=previous.x+(next.x-previous.x)*t;
      const crossingZ=previous.z+(next.z-previous.z)*t;
      if(inside(crossingX,crossingZ,platform)){
        landed=platform;landingX=crossingX;landingZ=crossingZ;break;
      }
    }
  }
  if(landed){
    next.x=landingX;next.z=landingZ;next.y=landed.y;vy=0;player.grounded=true;
  }else player.grounded=false;

  player.position={x:clamp(next.x,-32,32),y:clamp(next.y,-40,40),z:clamp(next.z,-8,290)};
  player.velocityX=player.position.x!==next.x?0:velocityX;
  player.velocityZ=player.position.z!==next.z?0:velocityZ;
  player.velocityY=vy;
  const deathReason=player.position.y<OBBY_VOID_DEATH_Y?"void":hitSpinner(player,nowMs)?"spinner":hitLaser(player)?"laser":null;
  if(deathReason){player.deathReason=deathReason;respawn(player);}
  for(let i=0;i<CHECKPOINTS.length;i++){
    const cp=CHECKPOINTS[i];
    if(inside(player.position.x,player.position.z,cp)&&player.position.y>=cp.y-.05)player.checkpoint=Math.max(player.checkpoint,i+1);
  }
  const finish=OBBY_PLATFORMS.find(p=>p.id==="finish");
  if(inside(player.position.x,player.position.z,finish)&&player.position.y>=finish.y-.05)player.completed=true;
  player.lastInputAt=nowMs;
  return player.position;
}
export function publicObbyPlayer(player){
  return {id:player.userId,username:player.username,ready:!!player.ready,position:player.position,grounded: player.grounded !== false,velocityX:Number(player.velocityX||0),velocityZ:Number(player.velocityZ||0),velocityY: Number(player.velocityY || 0),checkpoint:Number(player.checkpoint||0),completed:!!player.completed,deathCount:Number(player.deathCount||0),deathReason:player.deathReason||null};
}
