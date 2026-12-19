import * as T from 'three'

// The crack texture follows the real curved windshield, including after a spin.
export function impactGlass(){
 const canvas=document.createElement('canvas')
 canvas.width=canvas.height=768
 const c=canvas.getContext('2d')
 const seed=Math.random,points=[]
 c.lineCap='round'
 function stroke(a,b,w,opacity){
  c.strokeStyle='rgba(225,242,252,'+opacity+')'
  c.lineWidth=w;c.beginPath();c.moveTo(...a);c.lineTo(...b);c.stroke()
 }
 for(let i=0;i<33;i++){
  const phase=(i+seed()*.76)*Math.PI*2/33,ray=[[384,384]]
  for(let j=1;j<28;j++){
   const r=(j+seed()*.83)**1.53*2.2,t=phase+.072*(seed()-.5)
   const q=[384+r*Math.cos(t),384+r*Math.sin(t)]
   stroke(ray[j-1],q,.45+seed()*2,.93-j*.022)
   if(seed()>.7)stroke(q,[q[0]+r*.28*Math.cos(t+.62),q[1]+r*.28*Math.sin(t+.62)],.82,.57)
   ray.push(q)
  }
  points.push(ray)
 }
 for(let i=0;i<points.length;i++)for(let j=2;j<23;j++){
  if(seed()>j/23)stroke(points[i][j],points[(i+1)%33][j+(seed()>.54?1:0)],.42+seed()*1.4,.9-j*.026)
 }
 const map=new T.CanvasTexture(canvas)
 const uniforms={fracture:{value:map},impactSite:{value:new T.Vector3()},carInverse:{value:new T.Matrix4()}}
 function bind(car){
  const done=new Set()
  car.traverse(o=>{
   const m=o.material
   if(!o.isMesh||!m.isMeshStandardMaterial||!m.transparent||m.userData.driveOptics||m.opacity<.3||done.has(m))return
   done.add(m)
   m.onBeforeCompile=s=>{
    Object.assign(s.uniforms,uniforms)
    s.vertexShader='varying vec3 localGlass;uniform mat4 carInverse;\n'+s.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\nlocalGlass=(carInverse*modelMatrix*vec4(transformed,1.)).xyz;')
    s.fragmentShader='varying vec3 localGlass;uniform sampler2D fracture;uniform vec3 impactSite;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
     if(impactSite.z>0.&&localGlass.z<-.20&&abs(localGlass.x)<.83){
      vec2 uvCrack=(localGlass.xy-impactSite.xy)*vec2(.87,1.38)+.5;
      float a=texture2D(fracture,uvCrack).a*impactSite.z*(1.-smoothstep(.32,.48,distance(uvCrack,vec2(.5))));
      outgoingLight=mix(outgoingLight,vec3(.87,.95,1.),a);
      diffuseColor.a=max(diffuseColor.a,a);
     }
     #include <opaque_fragment>
    `)
   }
  })
 }
 function hit(g,h){
  if(h.force>10&&!h.rear&&h.zone!=='door')uniforms.impactSite.value.set(h.side*.34,g.car==='tank'?1.466:1.142,Math.min(1.65,(h.force-9)*.215))
 }
 return {bind,hit,clear(){uniforms.impactSite.value.z=0},pose(car){
  if(uniforms.impactSite.value.z>0){car.updateMatrixWorld();uniforms.carInverse.value.copy(car.matrixWorld).invert()}
 }}
}

// March along the viewing ray through a volume over the deformed hood.
// Independent plumes have cold gaps between them. Their base follows the car.
export function ignition(scene){
 const pixels=new Uint8Array(32*32*32)
 for(let i=0;i<pixels.length;i++)pixels[i]=Math.random()*256
 const noise=new T.Data3DTexture(pixels,32,32,32)
 noise.format=T.RedFormat;noise.minFilter=noise.magFilter=T.LinearFilter
 noise.wrapS=noise.wrapT=noise.wrapR=T.RepeatWrapping;noise.needsUpdate=true
 const t={value:0}
 const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.FrontSide,uniforms:{clock:t,grain:{value:noise}},
  vertexShader:`varying vec3 start,localEye;
  void main(){
   start=position;localEye=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;
   gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`,
  fragmentShader:`precision highp sampler3D;
  varying vec3 start,localEye;
  uniform sampler3D grain;
  uniform float clock;
  float f(vec3 p){return texture(grain,p/32.).r-.5;}
  float field(vec3 p){
   vec3 q=p*vec3(4.7,2.85,5.1);
   q.y-=clock*5.9;
   q.xz+=vec2(q.y*.13,sin(q.y*.73+clock*.42)*.41);
   float curl=f(q)+.52*f(q*2.19+vec3(0.,-clock*1.4,3.14))+.23*f(q*4.93);
   float h=p.y;
   p.x+=h*(.127*sin(4.1*h-clock*3.1)+curl*.33);
   p.z+=h*(.096*cos(clock*2.2-h*3.19)+.12);
   float left=1.-length((p-vec3(-.3,.10,-.07))*vec3(3.55,1.03,4.07));
   float right=1.-length((p-vec3(.33,.12,.064))*vec3(3.89,1.32,4.88));
   float core=1.-length((p-vec3(.01,.17,.18))*vec3(4.1,.97,5.16));
   float plume=max(max(left,right),core)+.14*abs(curl);
   return (plume+curl*(.86+h*.31))*smoothstep(-.14,.08,h)*(1.-smoothstep(1.19,1.73,h));
  }
  void main(){
   vec3 dir=normalize(start-localEye);
   vec3 bound=sign(dir)*vec3(1.02,1.02,.94);
   vec3 t=(bound-start)/(dir+1e-6);
   float stepSize=min(min(t.x,t.y),t.z)/22.;
   vec3 sum=vec3(0.);float trans=1.;
   vec3 p=start+dir*stepSize*fract(dot(floor(gl_FragCoord.xy),vec2(.75487766,.5698403)));
   p.y+=.8;
   for(int i=0;i<22;i++){
    float d=field(p);
    float a=1.-exp(-max(d-.065,0.)*stepSize*7.9);
    vec3 col=mix(vec3(.79,.009,.001),vec3(2.38,.104,.003),smoothstep(.07,.60,d));
    col=mix(col,vec3(3.8,1.21,.036),smoothstep(.62,1.47,d));
    sum+=trans*col*a;
    trans*=1.-a;
    if(trans<.016)break;
    p+=dir*stepSize;
   }
   if(trans>.994)discard;
   gl_FragColor=vec4(sum/(1.-trans),1.-trans);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
  }`})
 const fire=new T.Mesh(new T.BoxGeometry(2.04,2.04,1.88),mat)
 fire.visible=false;fire.renderOrder=2;scene.add(fire)
 return {hide(){fire.visible=false},show(p,dt,quaternion){
   fire.visible=true;fire.position.copy(p);fire.position.y+=.83
   fire.quaternion.copy(quaternion);t.value+=dt
 }}
}
