import * as T from 'three'
const {sin,cos,PI,abs,pow,max,min}=Math
const color=h=>new T.Color(h)
function random(seed){
 return ()=>{seed=Math.imul(1664525,seed)+1013904223|0;return (seed>>>0)/4294967296}
}
function meshData(){
 const vertices=[],colors=[],indices=[]
 function point(x,y,z,c){vertices.push(x,y,z);colors.push(c.r,c.g,c.b);return vertices.length/3-1}
 function tri(a,b,c){indices.push(a,b,c)}
 function finish(){
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.setIndex(indices);geo.computeVertexNormals();return geo
 }
 return {tri,point,finish}
}
// Map intact crowns, including all transparent outer twigs, onto curved
// radial fans. Each fan bends away from the trunk. The old tiny rectangles
// chopped branch tips off and stretched the bark across the needles.
export function evergreen(type,close,distant=false){
 const {point,tri,finish}=meshData(),uv=[],rng=random(71+type*247)
 const [left,right,mid]=[[2,562,248],[570,980,784],[995,1534,1288],[570,980,784]][type]
 const width=(right-left)/1024
 const tint=color([0xd1e4e6,0xe5eedc,0xdbe6ec,0xbddad2][type])
 // The cutout already carries fine needles. Preserve the central spine and
 // both silhouette edges at long range, only subdivide the near crowns.
 const N=close?5:3,steps=close?15:distant?2:5,half=close?2:1
 const lean=[.023,.005,-.051,-.025][type]
 const axis=h=>lean*h+.006*sin(7*h)
 const twist=h=>.07*sin(4*h)
 const bark=color(0xb9afad)
 const v=(x,y,z,u,h,c)=>{uv.push(u/1536,h);return point(x+axis(y),y,z,c)}
 if(close){
  for(let j=0;j<13;j++){
   const y=j/13
   for(let i=0;i<=7;i++){
    const a=i*PI*2/7
    const row=q=>{
     const r=(type===1||type===3?.011:.017)*(1.035-q**.77)
     return v(cos(a)*r,q,r*sin(a),224+42*(i/7),.01+(q*8%1)*.108,bark)
    }
    const k=row(y);row(y+1/13)
    if(i){tri(k-2,k,k+1);tri(k-2,k+1,k-1)}
   }
  }
 }
 for(let i=0;i<N;i++){
  const a=i*PI/N+rng()*.1,scale=i===0?1:.85+rng()*.16
  const height=i===0?1:.905+rng()*.09
  const arc=.12+rng()*.18
  const base=.84+.25*rng()
  for(let j=0;j<=steps;j++){
   const t=j/steps,y=t*height
   const uMid=type===2?1158+207*t+41*sin(4*t):mid
   const col=tint.clone().multiplyScalar((.61+Math.sqrt(t)*.67)*base)
   for(let colIndex=-half;colIndex<=half;colIndex++){
    const k=2*colIndex/half
    const u=k<0?uMid+(uMid-left)*k*.5:uMid+(right-uMid)*k*.5
    const r=(u-uMid)/1024*scale
    const q=a+twist(y)+k*arc*(.37+sin(t*4+1.4*i)*.42)
    const idx=v(cos(q)*r,y+(k*k*.25)*.013*sin(j*1.31+i),sin(q)*r,u,t,col)
    if(colIndex> -half&&j){
     const prev=idx-(half*2+1)
     tri(prev-1,idx-1,idx);tri(prev-1,idx,prev)
    }
   }
  }
 }
 const geo=finish()
 geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 return geo
}

// Small tufts on the verges mask the transition from the road to the forest.
export function sedge(){
 const {point,tri,finish}=meshData(),rng=random(3855)
 for(let i=0;i<26;i++){
  const a=rng()*PI*2,len=.29+rng()*.76,spread=rng()*.52
  const x=cos(a)*spread,z=sin(a)*spread,dx=cos(a+1.57)*.016,dz=sin(a+1.57)*.016
  const tip=color([0x777245,0x515e37,0x627642,0x84905a][i%4])
  const root=color(0x383e26)
  const p=point(x-dx,0,z-dz,root)
  point(x+dx,0,z+dz,root)
  point(x+.2*cos(a)-dx*.66,len*.63,z+.2*sin(a)-dz*.66,tip.clone().multiplyScalar(.69))
  point(x+.2*cos(a)+dx*.66,len*.63,z+.2*sin(a)+dz*.66,tip.clone().multiplyScalar(.69))
  point(x+.43*cos(a),len*.91,z+.43*sin(a),tip)
  tri(p,p+1,p+2);tri(p+1,p+3,p+2);tri(p+2,p+3,p+4)
 }
 return finish()
}

// A separate, rocky headland on the starboard side of the channel. Coordinates
// are local to the midpoint of the bridge. The waterline stays at world y=0.
export function headland(rock,leaf,fast){
 const island=new T.Group(),rng=random(84932),{point,tri,finish}=meshData()
 const rows=36,cols=128,uv=[],stands=[]
 function coast(t,v){
  const shore=44+15*cos(t*9+.17)+6*sin(t*22)+2.3*sin(t*31)
  const arch=sin(PI*t)**.76
  const ridge=sin(PI*v)**.8
  const fold=.85+.16*cos(15*t-3*v)+.067*sin(38*t+6*v)+.042*cos(101*t+16*v)
  const cut=2.1*sin(t*83+13*v)+2.7*cos(t*36-22*v)+1.4*sin(t*181-14*v)
  const bluff=4.1*sin(24*t+5*v)+2.5*cos(72*t-16*v)+2.1*sin(158*t+26*v)
  return [shore+v*179+bluff,-6+arch*ridge*(117*fold+cut),205-410*t]
 }
 for(let i=0;i<=cols;i++)for(let j=0;j<=rows;j++){
  const t=i/cols,v=j/rows,[x,y,z]=coast(t,v)
  const loose=sin(t*61-v*16)+.62*sin(120*t+7*v)
  const moss=min(1,max(0,(y-4)/42+.42*loose))
  const c=color(0xd3ccba).lerp(color(0x607554),moss).multiplyScalar(.66+.32*rng()+.13*loose)
  const k=point(x,y,z,c)
  uv.push(z/14,(y-.47*x)/14)
  if(i&&j){tri(k-rows-2,k,k-1);tri(k-rows-2,k-rows-1,k)}
  if(y>5&&v<.6&&rng()<(.13+.56*moss)&&i<cols){
   const h=8+16*rng()**1.3
   const [a,b,d]=coast(t+(rng()-.5)/cols,v+(rng()-.5)/rows)
   stands.push([a-.95,b-2,d,h,h*(1.05+.74*rng()),rng()*PI])
  }
 }
 const geometry=finish()
 geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
 const cliff=new T.Mesh(geometry,new T.MeshLambertMaterial({map:rock,vertexColors:true,side:T.DoubleSide}))
 cliff.layers.enable(1);island.add(cliff)
 // Keep the lower detail crowns at this distance, including in mirrors.
 const n=min(fast?725:485,stands.length)
 const pines=new T.InstancedMesh(evergreen(0,false),leaf,n),pose=new T.Object3D()
 for(let i=0;i<n;i++){
  const [x,y,z,h,w,a]=stands[Math.floor(i*stands.length/n)]
  pose.position.set(x,y,z);pose.scale.set(w,h,w);pose.rotation.y=a;pose.updateMatrix()
  pines.setMatrixAt(i,pose.matrix)
  pines.setColorAt(i,color(0x99abb2).lerp(color(0xe5e2c6),rng()))
 }
 pines.layers.enable(1);island.add(pines)
 return island
}

export function bay(scene,sky,fast,rock,horizon){
 const rnd=random(68187)
 // Coherent weathering on scales from isolated spurs down to scree.
 function sample(i,j){
  let n=Math.imul(i,0x1f1f1f1f)^Math.imul(j,0x673265ab)
  n=Math.imul(n^(n>>>16),0x45d9f3b)
  return ((n^(n>>>16))>>>0)/2147483648-1
 }
 function relief(x,z){
  const a=Math.floor(x),b=Math.floor(z),dx=x-a,dz=z-b
  const u=dx*dx*(3-2*dx),v=dz*dz*(3-2*dz)
  return (1-v)*((1-u)*sample(a,b)+u*sample(a+1,b))+v*((1-u)*sample(a,b+1)+u*sample(a+1,b+1))
 }
 // Successive ridges are real geometry, with an uneven foreshore below the water.
 for(let range=0;range<3;range++){
  const {point,tri,finish}=meshData()
  const steps=(fast?730:510)-range*(fast?95:65),rows=(fast?35:25)-range*5
  const deep=color([0x304f50,0x526e7b,0x7b96a5][range])
  const stone=color([0x7d8d7b,0x9aabb0,0xc1d0d9][range])
  const offsets=[502,784,1100]
  for(let i=0;i<=steps;i++){
   const z=1200-i*6200/steps,theta=.0053*z+range*3.12
   const shore=-offsets[range]+sin(theta)*86+sin(theta*2.15)*63+sin(theta*7.13)*19
   const mass=[.94,1.63,2.46][range]*(.90+.15*sin(theta+.8)+.13*sin(theta*2.1)+.063*cos(theta*4.2))
   for(let j=0;j<=rows;j++){
    const v=j/rows,x=shore-v*(386+range*64)
    // Warp a watershed along the ridge. Spurs run down to the coast rather
    // than repeating the same sine wave from the shore to the crest.
    const apron=sin(PI*v),inland=-offsets[range]-v*410
    const q=z+relief(inland/152,z/246)*33+28*v
    const saddle=relief(q/185,inland/255)
    const gully=1-abs(relief(q/83,inland/149))
    const scree=relief(q/32,x/71)*5+relief(q/14,x/34)*2.5
    const crest=1-Math.hypot(2*v-1+.21*saddle,.09)
    const ridge=apron*(.44+.56*crest)
    const y=-12+mass*(ridge*(106+49*saddle+32*gully)+apron*(scree+10*relief(q/91,inland/101)))+5*sin(theta*3.4)
    const c=deep.clone().lerp(stone,min(.94,max(0,(ridge-.46)*1.4+.26*gully))).multiplyScalar(.58+.38*gully+.12*rnd())
    const k=point(x,y,z,c)
    if(i&&j){tri(k-rows-2,k-1,k);tri(k-rows-2,k,k-rows-1)}
   }
  }
  // Project rock grain onto the hillsides, with a separate aerial perspective
  // for each range. Camera-relative depth limits preserve the distant horizon.
  const terrain=finish(),p=terrain.attributes.position,uv=[]
  for(let i=0;i<p.count;i++)uv.push(p.getZ(i)/84,(p.getY(i)-p.getX(i)*.42)/83)
  terrain.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  const mat=new T.ShaderMaterial({side:T.DoubleSide,vertexColors:true,uniforms:{horizon,rockMap:{value:rock},layer:{value:range}},
   vertexShader:`varying vec2 st;varying vec3 tint,face;varying float distanceToEye,altitude;
    void main(){st=uv;tint=color;face=normal;altitude=position.y;vec4 mv=modelViewMatrix*vec4(position,1.);distanceToEye=length(mv.xyz);gl_Position=projectionMatrix*mv;}`,
   fragmentShader:`uniform vec3 horizon;uniform sampler2D rockMap;uniform float layer;varying vec2 st;varying vec3 tint,face;varying float distanceToEye,altitude;
    void main(){
     vec3 n=normalize(face);
     float rough=texture2D(rockMap,st*vec2(1.19,.68)).r;
     float grit=texture2D(rockMap,st.yx*vec2(3.4,6.8)).g;
     float seam=texture2D(rockMap,st*.236).g;
     vec3 sun=normalize(vec3(horizon.b<.5?.42:-.46,.55,-.83));
     float light=.38+.92*max(0.,dot(n,sun));
     float slope=1.-abs(n.y);
     float rockiness=smoothstep(.32,.81,slope+.37*grit+.24*rough+.00062*altitude);
     vec3 pine=tint*vec3(.39,.61,.38)*(.56+grit*1.69+seam*.48);
     vec3 crag=mix(vec3(.07,.089,.103),vec3(.41,.39,.342),smoothstep(.04,.62,rough+.34*grit));
     vec3 hue=mix(pine,crag,rockiness);
     float snow=smoothstep(171.,243.,altitude+rough*82.+grit*49.-slope*123.);
     hue=mix(hue,vec3(.83,.88,.93),snow)*light*(.74+.58*seam);
     float mist=1.-smoothstep(0.,84.+layer*39.,altitude);
     float haze=.042+.053*layer+.51*smoothstep(390.,2200.,distanceToEye)+.095*mist;
     vec3 air=mix(vec3(.226,.316,.397),vec3(.52,.62,.68),mist*.43);
     vec3 col=mix(hue,air,haze);
     col=mix(col,vec3(.4,.51,.588),smoothstep(1950.,2900.,distanceToEye));
     gl_FragColor=vec4(col*horizon,1.);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
    }`})
  const ridgeMesh=new T.Mesh(terrain,mat);ridgeMesh.layers.enable(1);scene.add(ridgeMesh)
 }
 const bytes=new Uint8Array(256*256*4)
 for(let i=0;i<bytes.length;i++)bytes[i]=rnd()*256
 const noise=new T.DataTexture(bytes,256,256)
 noise.wrapS=noise.wrapT=T.RepeatWrapping;noise.magFilter=T.LinearFilter
 noise.minFilter=T.LinearMipMapLinearFilter;noise.generateMipmaps=true;noise.needsUpdate=true
 const mat=new T.ShaderMaterial({
  uniforms:{horizon,t:{value:0},sky:{value:sky},noiseMap:{value:noise}},
  vertexShader:`uniform float t; varying vec3 world;
   void main(){
    world=(modelMatrix*vec4(position,1.)).xyz;
    world.y += .18*sin(world.x*.18+world.z*.12+t*.87)+.11*cos(world.z*.29-t*1.17);
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
   }`,
  fragmentShader:`uniform float t;uniform vec3 horizon;uniform sampler2D sky,noiseMap;varying vec3 world;
   void main(){
    vec3 V=normalize(cameraPosition-world);
    vec2 p=world.xz;
    float dist=length(cameraPosition-world);
    float haze=smoothstep(170.,1150.,dist);
    mat2 r=mat2(.8,-.6,.6,.8);
    vec2 patches=texture2D(noiseMap,p*.00017+vec2(.00064,-.00031)*t).rg-.5;
    vec2 a=texture2D(noiseMap,p*vec2(.0012,.0036)+.023*patches+vec2(.0015,.002)*t).rg-.5;
    vec2 b=texture2D(noiseMap,(r*p)*vec2(.004,.0104)+.01*a-vec2(.003,.005)*t).gb-.5;
    vec2 c=texture2D(noiseMap,p*vec2(.017,.035)+vec2(.005,-.012)*t).ba-.5;
    vec2 n=(patches*.09+a*.17+b*.14+c*.105)*(1.-haze*.82);
    vec3 N=normalize(vec3(n.x,1.,n.y));
    vec3 R=reflect(-V,N);
    vec2 uv=vec2(fract(atan(R.z,R.x)*.159155+.851),asin(clamp(R.y,0.,1.))*.31831+.5);
    vec3 reflection=texture2D(sky,uv,1.25).rgb;
    float fresnel=pow(1.-clamp(dot(V,N),0.,1.),3.6);
    vec3 deep=mix(vec3(.006,.083,.122),vec3(.012,.244,.258),.55+patches.r*.82);
    vec3 sea=mix(deep,mix(vec3(.075,.182,.25),reflection,.59),.27+fresnel*.72);
    vec3 sun=normalize(vec3(-.92,.31,-.23));
    float g=max(0.,dot(R,sun));
    sea+=vec3(1.,.87,.61)*(pow(g,480.)*2.9+pow(g,34.)*.13);
    sea+=vec3(.038,.063,.078)*smoothstep(.18,.76,b.y+a.y);
    gl_FragColor=vec4(mix(sea,vec3(.38,.53,.64),haze*.86)*horizon,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`
 })
 const water=new T.Mesh(new T.PlaneGeometry(4400,6900,80,114),mat)
 water.rotation.x=-PI*.5;water.position.z=-1800;scene.add(water)
 return t=>{mat.uniforms.t.value=t}
}
