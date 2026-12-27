import assert from 'node:assert/strict';
import {Vector3} from '../vendor/three.module.min.js';
import {R} from '../terrain.js';
import {TerrainHorizon} from '../terrain-horizon.js';

const side=112,mid=55.5,cell=113;
const height=p=>730+297*Math.sin(5209*p.y+17431*p.z)+93*Math.cos(14210*p.x);
const sun=new Vector3(.72,.36,.58).normalize();
let calls=0;
const horizon=new TerrainHorizon(p=>{calls++;return height(p)});
function settle(up,alt,expected){
 const before=calls,old=horizon.active,published=horizon.published;
 for(let frame=0;frame<110&&horizon.published===published;frame++){
  const initial=calls;
  horizon.update(up,alt,1e4,sun);
  assert(calls-initial<=224);
  if(horizon.stage!=='idle')assert.equal(horizon.active,old);
 }
 assert.equal(horizon.published,published+1);
 const c=horizon.active,p=new Vector3();
 assert.equal(calls-before,expected);
 assert(c.up.distanceTo(up)*R<c.cell);
 for(let y=0;y<side;y++)for(let x=0;x<side;x++){
  p.copy(c.base).addScaledVector(c.x,(x+c.col-mid)*c.cell/R)
   .addScaledVector(c.y,(y+c.row-mid)*c.cell/R).normalize();
  assert.equal(c.h[y*side+x],Math.fround(height(p)));
 }
}
for(const start of [new Vector3(1,.7,-.3).normalize(),new Vector3(0,1,0)]){
 settle(start,700,side**2);
 const {x,y}=horizon.active;
 const pan=(a,b)=>start.clone().addScaledVector(x,a*cell/R).addScaledVector(y,b*cell/R).normalize();
 settle(pan(19,0),700,19*side);
 settle(pan(-2,21),700,side**2-(side-21)**2);
 sun.negate();settle(pan(-2,21),700,0);
 settle(pan(-2,-5),700,26*side);
 // Discard a partial chart without leaking the old height strips.
 horizon.update(pan(27,-5),700,0,sun);
 assert.equal(horizon.stage,'height');
 settle(pan(105,0),700,side**2);
 settle(pan(105,0),2300,side**2);
}
horizon.dispose();
console.log('PASS moving terrain shadow map, 12544 initial probes, 2128 for a 19-cell shift, zero for relighting');
