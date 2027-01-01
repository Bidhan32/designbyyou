export const fullFrame=[[0,0],[1,0],[1,1],[0,1]];

export function validFrame(points){
  return Array.isArray(points) && points.length===4 &&
    points.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&n>=0&&n<=1)) &&
    points.every(([x,y],i)=>{
      const [a,b]=points[(i+1)%4], [c,d]=points[(i+2)%4];
      return (a-x)*(d-y)-(b-y)*(c-x)>.0005;
    });
}

// Inverse of the unit-square to quadrilateral homography, up to scale.
// Sample backwards to avoid cracks between triangles at steep angles.
export function inverseFrame(points){
  const [[x,y],[s,t],[u,v],[p,q]]=validFrame(points)?points:fullFrame;
  const dx=s-u,dy=t-v,ex=p-u,ey=q-v;
  const k=x-s+u-p,l=y-t+v-q,det=dx*ey-ex*dy;
  const g=(k*ey-ex*l)/det,h=(dx*l-k*dy)/det;
  const a=s*(1+g)-x,b=p*(1+h)-x,d=t*(1+g)-y,e=q*(1+h)-y;
  return [e-y*h,x*h-b,b*y-x*e,y*g-d,a-x*g,x*d-a*y,d*h-e*g,b*g-a*h,a*e-b*d];
}

const samples=new WeakMap();
function texturePixels(tile){
  if(samples.has(tile))return samples.get(tile);
  const canvas=document.createElement("canvas");
  const scale=Math.min(1,1024/Math.max(tile.width,tile.height));
  canvas.width=Math.max(1,Math.round(tile.width*scale));
  canvas.height=Math.max(1,Math.round(tile.height*scale));
  const ctx=canvas.getContext("2d");
  ctx.drawImage(tile,0,0,canvas.width,canvas.height);
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
  samples.set(tile,pixels);
  return pixels;
}

export function projectTexture(ctx,settings,field){
  const {width:w,height:h}=ctx.canvas;
  const {width:tw,height:th,data:src}=texturePixels(settings.tile);
  const [a,b,c,d,e,f,g,k,l]=inverseFrame(settings.frame);
  const single=settings.placement==="single";
  const bend=field&&settings.drape>0?Math.min(100,settings.drape)/100:0;
  const angle=(settings.angle||0)*Math.PI/180;
  const cos=Math.cos(angle),sin=Math.sin(angle);
  const size=Math.max(w,h)*Math.max(3,settings.scale||22)/100;
  const ox=(settings.x||0)/100,oy=(settings.y||0)/100;
  const step=Math.max(1,Math.floor(262144/w));
  for(let row=0;row<h;row+=step){
    const strip=ctx.getImageData(0,row,w,Math.min(step,h-row)),out=strip.data;
    for(let j=0;j<strip.height;j++){
      const y=(row+j+.5)/h;
      for(let i=0;i<w;i++){
        const n=(j*w+i)*4;
        if(!out[n+3])continue;
        const x=(i+.5)/w,z=g*x+k*y+l;
        let u=(a*x+b*y+c)/z,v=(d*x+e*y+f)/z;
        if(u<0||v<0||u>1||v>1||!Number.isFinite(u+v)){out[n+3]=0;continue;}
        // Warp only the print coordinates, keeping the original mask fixed.
        if(bend){
          u+=field(i,row+j,1)*bend*.018;
          v+=field(i,row+j,2)*bend*.018;
          u=Math.max(0,Math.min(1,u));v=Math.max(0,Math.min(1,v));
        }
        if(!single){
          const px=(u-ox)*w,py=(v-oy)*h;
          u=(cos*px+sin*py)/size;
          v=(cos*py-sin*px)*tw/(size*th);
          u-=Math.floor(u);v-=Math.floor(v);
        }
        const tx=u*tw-.5,ty=v*th-.5;
        const ix=Math.floor(tx),iy=Math.floor(ty),fx=tx-ix,fy=ty-iy;
        const x0=ix<0?(single?0:tw-1):ix,x1=ix+1===tw?(single?tw-1:0):ix+1;
        const y0=iy<0?(single?0:th-1):iy,y1=iy+1===th?(single?th-1:0):iy+1;
        const A=(y0*tw+x0)*4,B=(y0*tw+x1)*4,C=(y1*tw+x0)*4,D=(y1*tw+x1)*4;
        const wa=(1-fx)*(1-fy)*src[A+3],wb=fx*(1-fy)*src[B+3],
          wc=(1-fx)*fy*src[C+3],wd=fx*fy*src[D+3];
        const alpha=wa+wb+wc+wd;
        out[n+3]*=alpha/255;
        if(alpha)for(let ch=0;ch<3;ch++)
          out[n+ch]=(src[A+ch]*wa+src[B+ch]*wb+src[C+ch]*wc+src[D+ch]*wd)/alpha;
      }
    }
    ctx.putImageData(strip,0,row);
  }
}
