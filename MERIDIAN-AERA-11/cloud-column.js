// CPU equivalent of the spherical projection and the soft storm footprint
// in cloud-shadow.js. One receiver can be at sea level or on a lower cloud.
// Ray and radial are unit vectors in ECEF. Heights are metres above sea level.
const R=6371000;
export function projectCloudRay(out,n,ray,height,h=0){
 const r=R+h,gap=(height-h)*(2*R+h+height),b=r*n.dot(ray),root=Math.sqrt(b*b+gap);
 return out.copy(n).addScaledVector(ray,(b<0?root-b:gap/(root+b))/r).normalize();
}
const smooth=(a,b,v)=>{const t=Math.max(0,Math.min(1,(v-a)/(b-a)));return t*t*(3-2*t);};
export function stormPenumbra(p,n,ray,c,a,d,h=0){
 if(!c||c.w<=.001||h>=d.z)return 0;
 const layer=Math.min(d.z,Math.max(d.x,.5*(h+d.z)));
 projectCloudRay(p,n,ray,layer,h).sub(c).multiplyScalar(R);
 const u=p.dot(a)*a.w;
 const v=d.y*(p.x*(a.y*c.z-a.z*c.y)+p.y*(a.z*c.x-a.x*c.z)+p.z*(a.x*c.y-a.y*c.x));
 return c.w*(1-smooth(.16,1.16,u*u+v*v))*(1-smooth(d.x,d.z,h));
}
