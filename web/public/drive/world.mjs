import {gravelY,hump} from './suspension.mjs?v=30'
import {afterRain} from './rain.mjs?v=30'
import {crossing} from './span.mjs?v=32'
import {bay,evergreen,sedge,headland} from './bay.mjs?v=41'
import * as T from 'three'
import {urbanAt,streets,edge,features,shoulder,signOffset} from './verge.mjs?v=30'
import {at,L,clamp,currentRoad} from './drive.mjs?v=30'
const {sin,cos,abs,max,min}=Math
const vec=p=>new T.Vector3(p.x,p.y,p.z)
function canvas(draw,w=256,h=256){
 const cv=document.createElement('canvas');cv.width=w;cv.height=h;draw(cv.getContext('2d'))
 const tex=new T.CanvasTexture(cv);tex.colorSpace=T.SRGBColorSpace;return tex
}
function surface(color,map){return new T.MeshLambertMaterial({color,map:map||null,side:T.DoubleSide})}
export async function world(scene,fast,redraw,compact=false){
 // Play immediately with local grain and daylight. Network images refine the
 // SAME textures as they arrive, and a missing optional JPG can't block play.
 const clouds=canvas(c=>{
  const g=c.createLinearGradient(0,0,0,256)
  for(const [t,v] of [[0,'#276aac'],[.39,'#aed1ef'],[.51,'#ffe4c1'],[.57,'#7e8983'],[1,'#283139']])g.addColorStop(t,v)
  c.fillStyle=g;c.fillRect(0,0,512,256)
 },512,256)
 function grain(shade){
  const t=canvas(c=>{
   let seed=45
   const data=c.createImageData(256,256)
   for(let i=0;i<data.data.length;i+=4){
    seed=Math.imul(1664525,seed)+1013904223|0
    const q=shade+(seed>>>26)-32
    data.data.set([q,q,q,255],i)
   }
   c.putImageData(data,0,0)
  })
  t.wrapS=t.wrapT=T.RepeatWrapping
  return t
 }
 const sky=clouds,asphalt=grain(87),rock=grain(158),grass=grain(138)
 asphalt.anisotropy=4
 const lightMap=new T.CanvasTexture(sky.image)
 lightMap.colorSpace=sky.colorSpace
 sky.mapping=lightMap.mapping=T.EquirectangularReflectionMapping
 sky.wrapS=T.RepeatWrapping
 scene.background=new T.Color(0xa2c8e2);scene.environment=lightMap
 // Only sample sky above the landscape of the source panorama. Blend the
 // bottom into the same marine haze as the distant mountain ranges.
 const cloudy=new Uint8Array(64*64*4)
 let weather=51471
 for(let i=0;i<cloudy.length;i++)cloudy[i]=(weather=Math.imul(weather,1664525)+1013904223)>>>24
 const cover=new T.DataTexture(cloudy,64,64)
 cover.wrapS=cover.wrapT=T.RepeatWrapping;cover.magFilter=T.LinearFilter;cover.minFilter=T.LinearMipMapLinearFilter;cover.generateMipmaps=true;cover.needsUpdate=true
 const cloudTime={value:0}
 const phase={value:0},horizon={value:new T.Color(0xffffff)}
 const skyDome=new T.Mesh(new T.SphereGeometry(2850,48,24),new T.ShaderMaterial({
  side:T.BackSide,depthWrite:false,uniforms:{phase,cloudTime,sky:{value:sky},cover:{value:cover}},
  vertexShader:`varying vec3 dir;void main(){
   dir=position;gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);
  }`,
  fragmentShader:`varying vec3 dir;uniform sampler2D sky,cover;uniform float phase,cloudTime;void main(){
   vec3 d=normalize(dir);float h=clamp(d.y,0.,1.);
   // The panorama is horizon-clean. A low angle viewpoint compresses the cloud
   // ceiling, and humid air desaturates distant cloud banks towards the coast.
   vec2 uv=vec2(fract(atan(d.z,d.x)*.159155+.851+cloudTime*.00021),
      .527+.455*pow(asin(h)*.63662,.74));
   vec3 clouds=texture2D(sky,uv).rgb;
   float lum=dot(clouds,vec3(.2126,.7152,.0722));
   vec2 plane=d.xz/(h+.121)+vec2(cloudTime*.004,0.);
   float mass=texture2D(cover,plane*.032+.137).r*.56+texture2D(cover,plane*.086).g*.28+texture2D(cover,plane*.205).b*.16;
   float edge=smoothstep(.15,.5,lum+.12*(mass-.5));
   float glare=pow(max(0.,dot(d,normalize(vec3(-.26,.17,-1.)))),10.);
   float mist=exp(-h*15.);
   vec3 clear=mix(vec3(lum),clouds,.52)*(.47+.61*mass);
   clear*=mix(vec3(.48,.64,.81),vec3(1.08,1.05,1.),edge);
   clear+=vec3(1.,.87,.71)*glare*(.21+.46*edge)*(1.-mass*.57);
   vec3 col=mix(clear,vec3(.48,.58,.66),.79*mist);
   col+=vec3(.08,.052,.031)*smoothstep(.42,.78,mass)*edge*(1.-mist);
   float sunAngle=max(0.,dot(d,normalize(vec3(-6.,8.,-13.))));
   vec3 sunGlow=vec3(1.,.92,.79)*(.21*pow(sunAngle,9.)+1.8*pow(sunAngle,270.));
   gl_FragColor=vec4(col+sunGlow,1.);
   if(phase>.5){
    float disc=dot(d,normalize(vec3(.18,.091,-1.)));
    float west=pow(max(0.,disc),7.);
    vec3 amb=mix(vec3(.97,.46,.227),vec3(.052,.107,.246),smoothstep(.0,.41,h));
    vec3 high=mix(vec3(.149,.112,.17),vec3(.76,.395,.278),smoothstep(.25,.78,lum));
    vec3 pink=mix(amb,high,edge*.84*(1.-mist))*(.71+.47*mass+.17*lum);
    pink+=vec3(1.75,.66,.18)*west*exp(-h*5.)*(1.-.68*edge)+vec3(5.,2.4,1.5)*smoothstep(.99978,.99991,disc);
    vec3 moon=mix(vec3(.088,.137,.242),vec3(.004,.012,.048),smoothstep(.0,.32,h));
    moon*=.48+.42*mass+.45*lum;
    float star=fract(sin(dot(floor((uv-vec2(cloudTime*.00021,0.))*vec2(2700.,1100.)),vec2(49.2,73.6)))*15731.743);
    moon+=smoothstep(.996,1.,star)*.54*smoothstep(.05,.37,h)*(1.-edge);
    float m=max(0.,dot(d,normalize(vec3(-.25,.23,-1.))));
    moon+=vec3(.64,.76,1.)*(.2*pow(m,130.)+1.7*smoothstep(.99978,.99994,m));
    gl_FragColor.rgb=phase>1.5?moon:pink;
   }
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
  }`
 }))
 skyDome.layers.enable(1);skyDome.frustumCulled=false;skyDome.renderOrder=-100;scene.add(skyDome)
 // Limit cubemap and PMREM resolution independently of the sky panorama.
 function refine(file,tex,width){
  const image=new Image()
  image.fetchPriority='low';image.decoding='async'
  image.onload=()=>{
   function downsample(size){
    const c=document.createElement('canvas');c.width=Math.min(image.width,size);c.height=Math.round(c.width*image.height/image.width)
    c.getContext('2d').drawImage(image,0,0,c.width,c.height)
    return c
   }
   tex.dispose();tex.image=downsample(width);tex.needsUpdate=true
   if(tex===sky){
    lightMap.dispose();lightMap.image=downsample(fast?1024:768);lightMap.needsUpdate=true
   }
   redraw()
  }
  image.src='./assets/'+file
 }
 requestAnimationFrame(()=>requestAnimationFrame(()=>{
  refine('skylight.webp',sky,fast?3072:2048)
  refine('aerial_asphalt_01.jpg',asphalt,2048)
  refine('rock_08.jpg',rock,1024);refine('forest_ground_04.jpg',grass,1024)
 }))
 scene.backgroundRotation.y=2.205;scene.environmentRotation.y=2.205
 scene.backgroundIntensity=1.04;scene.environmentIntensity=1.05
 scene.fog=new T.FogExp2(0xb4c6cc,.0021)
 const sun=new T.DirectionalLight(0xffe6ba,2.1)
 sun.castShadow=true
 sun.shadow.mapSize.setScalar(fast?1536:compact?896:1280)
 Object.assign(sun.shadow.camera,{left:-5,right:5,bottom:-5,top:5,near:.5,far:38})
 sun.shadow.camera.updateProjectionMatrix()
 sun.shadow.normalBias=.008;sun.shadow.bias=-.00014;sun.shadow.radius=2
 sun.position.set(-6,8,-13);scene.add(sun,sun.target)
 const fill=new T.HemisphereLight(0xd2ebff,0x9a836d,.65)
 const beamLight=new T.SpotLight(0xe4f3ff,0,52,.57,.62,1.46)
 scene.add(fill,beamLight,beamLight.target)
 scene.traverse(o=>{if(o.isLight)o.layers.enable(1)})
 const road=surface(0xc5c4c3,asphalt),bank=surface(0x888779,rock),sand=surface(0xc4c694,grass)
 const rain=afterRain(road,scene,fast)
 const line=surface(0xfff6d8),steel=new T.MeshStandardMaterial({color:0x89929a,roughness:.43,metalness:.57,side:T.DoubleSide})
 const orange=surface(0xffa209),white=surface(0xdddac9)
 const box=new T.BoxGeometry(),boulder=new T.DodecahedronGeometry(1,1)
 // Gravel chips are a few pixels across. Keep their placement, but don't
 // send the entire 144-triangle cliff mesh to both the road and shadow pass.
 const chip=new T.OctahedronGeometry(1)
 chip.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(chip.attributes.position.count*3).fill(.8),3))
 const stonePos=boulder.attributes.position
 for(let i=0;i<stonePos.count;i++){
  const x=stonePos.getX(i),y=stonePos.getY(i),z=stonePos.getZ(i)
  const f=.92+.12*cos(x*11+y*4)*sin(z*10-x*7)+.08*sin(y*5+z*3)
  stonePos.setXYZ(i,f*x+.24*y,f*y,f*z)
 }
 boulder.computeVertexNormals()
 const stoneColor=[]
 for(let i=0;i<stonePos.count;i++){
  const f=stonePos.getY(i)>.54
  stoneColor.push(f?.43:.79,f?.64:.81,f?.29:.84)
 }
 boulder.setAttribute('color',new T.Float32BufferAttribute(stoneColor,3))
 const signMap=canvas(ctx=>{
  ctx.fillStyle='#f7fbf6';ctx.fillRect(0,0,256,256);ctx.fillStyle='#b62d18'
  ctx.beginPath();for(let [x,y] of [[36,0],[146,0],[245,128],[146,256],[36,256],[135,128]])ctx.lineTo(x,y);ctx.fill()
 })
 const arrow=surface(0xffffff,signMap)
 const trees=[0,1,2,3].map(i=>[evergreen(i,false),evergreen(i,true),compact?evergreen(i,false,true):null])
 const grassBlade=sedge(),thatch=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
 const leaf=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,alphaTest:.46,alphaToCoverage:true,toneMapped:false,visible:false})
 const canopyDepth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.DoubleSide,alphaTest:.53})
 const sway={value:0}
 // Use the same wind and asymmetry for the branches and their shadows.
 function needles(shader){
  shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   vec2 root=instanceMatrix[3].xz;
   float phase=dot(root,vec2(.31,.056));
   float h=position.y,tip=h*h;
   float seed=sin(phase*4.18+root.x*.03);
   float bend=sin(phase*.43+root.y*.53);
   transformed.y*=.923+.112*seed;
   transformed.z+=bend*.053*tip;
   transformed.x+=.033*seed*h+.006*tip*sin(phase+h*3.+swayTime);
   transformed.xz*=.98+.124*cos(phase*1.07)+.057*sin(h*16.+phase);
   float aspect=length(instanceMatrix[1].xyz)/max(.1,length(instanceMatrix[0].xyz));
   transformed.xz*=1.+smoothstep(1.3,2.7,aspect)*.87*smoothstep(.12,.32,h);
   #ifdef USE_COLOR
    vec2 radial=mat3(instanceMatrix)[0].xz*position.x+mat3(instanceMatrix)[2].xz*position.z;
    float side=dot(radial,vec2(-.42,-.91))/max(.37,length(radial));
    vec3 variant=mix(vec3(.66,.88,.87),vec3(1.03,1.02,.88),.5+.5*bend);
    float heightTint=smoothstep(.04,.88,h);
    float canopyShade=.74+.38*heightTint+.13*sin(phase+9.*h);
    vColor.rgb*=variant*canopyShade*(.89+.25*side+.09*seed);
   #endif
  `)
  shader.vertexShader='uniform float swayTime;\n'+shader.vertexShader
  shader.uniforms.swayTime=sway
 }
 canopyDepth.onBeforeCompile=needles
 leaf.onBeforeCompile=shader=>{
  needles(shader)
  // Fade nearby foliage out of the chase camera, keeping the road visible.
  shader.fragmentShader=shader.fragmentShader.replace('#include <alphatest_fragment>',`
   #include <alphatest_fragment>
   float fade=smoothstep(1.2,5.6,1.0/gl_FragCoord.w);
   if(fade<1.0 && fade<fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584)))))discard;
  `)
 }
 const loader=new T.TextureLoader()
 function crowns(retry=false){
  loader.load('./assets/trees.webp'+(retry?'?retry=1':''),t=>{
   t.colorSpace=T.SRGBColorSpace;t.anisotropy=4
   leaf.map=canopyDepth.map=t;leaf.visible=true
   leaf.needsUpdate=canopyDepth.needsUpdate=true;redraw()
  },undefined,()=>{if(!retry)setTimeout(()=>crowns(true),1100)})
 }
 crowns()
 const asphaltOnly=[],gravelOnly=[]
 const grit=grain(145),gravel=surface(0xffffff,grit);gravel.vertexColors=true
 let terrainKey,gritReady=false
 grit.anisotropy=8
 rock.anisotropy=4
 const chunks=[],posts=[]
 function rise(s,l){
  const beyond=max(0,abs(l)-edge(s,terrainKey==='taiga')-.95)
  if(!beyond)return shoulder(s,l,terrainKey==='taiga')
  const depth=clamp(beyond*.1,0,1)
  const slope=terrainKey==='taiga'?(1.04+.47*sin(.021*s+.31*l)+.33*cos(.009*s+l*.132))*(l>0||s<1680||s>3040?1:-.51):l>0?(1.08+.37*sin(s*.031)+.055*sin(s*.121+l*.37)):-1.39
  const horizon=clamp((abs(l)-43)/30,0,1)
  const height=beyond*slope*depth*(1-.99*bridge(s))-.36*depth-bridge(s)*depth*64
  const fold=sin(.214*s+.23*l)+.49*sin(.39*s+.35*l)+.21*cos(.54*s-.48*l)
  return shoulder(s,l,terrainKey==='taiga')*max(.04,1-depth)+height*(1-horizon)-horizon*78+depth*clamp((abs(l)-8)/9,0,1)*fold*1.8
 }
 function bridge(s){return terrainKey==='taiga'?0:clamp(min((s-885)/55,(1320-s)/70),0,1)}
 const shadow=surface(0xffffff,canvas(ctx=>{
  const g=ctx.createRadialGradient(128,128,2,128,128,122);g.addColorStop(0,'#16121b');g.addColorStop(1,'rgba(26,30,36,0)');ctx.fillStyle=g;ctx.fillRect(0,0,256,256)
 }))
 shadow.transparent=true;shadow.opacity=.5;shadow.depthWrite=false
 const plane=new T.PlaneGeometry()
 // Keep the collidable trunks visible while the canopy atlas loads or retries.
 const core=new T.CylinderGeometry(.62,1,1,7)
 const bark=surface(0x968371,rock)
 // Mature groves beyond the bridge alternate with open coastal meadows.
 // Trunk radii and positions stay aligned with the collision geometry.
 const grove=s=>T.MathUtils.smoothstep(s,1390,1530)*(1-T.MathUtils.smoothstep(s,1960,2090))+
    T.MathUtils.smoothstep(s,2350,2490)*(1-T.MathUtils.smoothstep(s,2860,2950))
 function build(start,dirt){
  // Detail is stable across retries, reverse driving and late starts.
  let seed=450215^Math.imul(start,7919)
  const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  const group=new T.Group();const forest=[];scene.add(group)
  const end=start+200, batches=new Map(),tmp=new T.Object3D()
  function add(geo,mat,p,x,y,z,rot=0,pitch=0,roll=0,canopy=false){
   const id=geo.id+':'+mat.id+(canopy?'c':'')
   if(!batches.has(id))batches.set(id,{geo,mat,canopy,items:[]})
   tmp.position.copy(p);tmp.rotation.set(pitch,rot,roll,'YXZ');tmp.scale.set(x,y,z);tmp.updateMatrix()
   batches.get(id).items.push(tmp.matrix.clone())
  }
  function strip(mat,cols,dy,repeat=5,step=2){
   let ps=[],ix=[],uv=[],w=cols.length
   for(let s=start;s<=end;s+=step)cols.forEach(([l,h],i)=>{
    let p=at(s,l,h+dy(s,l)),j=ps.length/3;ps.push(p.x,p.y,p.z);uv.push(l/repeat,s/repeat)
    const beneathSpan=!dirt&&(mat===sand||mat===bank)&&s>900&&s<=1300
    if(i&&s>start&&!beneathSpan)ix.push(j-w-1,j-w,j-1,j-w,j,j-1)
   })
   let geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(ps,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(ix);geo.computeVertexNormals()
   if(mat===sand||mat===bank){
    const colors=[]
    for(let j=0;j<ps.length/3;j++){
     const s=uv[j*2+1]*repeat,l=uv[j*2]*repeat,b=bridge(s)
     const f=clamp(.44+.25*cos(l*.96+s*.24)+.19*sin(s*.54+l*.67)+.2*sin(l*1.3-s*.82),0,1)
     const under=clamp((abs(l)-6.4)/7,0,1)*(.4+.29*sin(s*.39+l*.6)+.23*cos(s*.73-l*.63))
     const shade=(1-.62*under)*(1-grove(s)*(.14+.21*f))
     colors.push((.69-.29*f+b*.17)*shade,(.72+.08*f)*shade,(.72-.23*f+b*.38)*shade)
    }
    geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    mat.vertexColors=true
   }
   const item=new T.Mesh(geo,mat);item.userData.strip=true;item.userData.road=mat===road;item.receiveShadow=true;group.add(item)
   if(mat===road||mat===line)asphaltOnly.push(item)
   if(mat===gravel){
    const colors=[]
    for(let i=0;i<ps.length/3;i++){
     const l=uv[2*i]*repeat,s=uv[2*i+1]*repeat,h=gravelY(s,l)
     const axis=.27*sin(.062*s)+.11*sin(.21*s)
     const rut=Math.exp(-(((abs(l-axis)-.87)/.34)**2))*.4+.19*Math.exp(-(((abs(l+axis)-3.44)/.42)**2))
     const fringes=clamp((abs(l)-4.2+.51*sin(s*.41))/1.93,0,1)
     const fleck=sin(s*158.29+l*971.64)*.07
     const v=1+fleck-rut-.18*clamp(h*2,0,1)+.16*sin(s*.56+l)
     colors.push((1.16-.6*fringes)*v,(1.28-.32*fringes)*v,(1.38-.62*fringes)*v)
    }
    geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));gravelOnly.push(item)
   }
  }
  const flat=()=>0
  strip(road,[[-6.3,0],[0,0],[6.3,0]],flat,6.5)
  function mounds(){
  strip(gravel,Array.from({length:29},(_,i)=>[(i-14)*.45,0]),gravelY,3.4,.5)
  // Small flags on the shoulders of the mound indicate two possible lines.
  const flags=new T.Group();group.add(flags);gravelOnly.push(flags)
  for(let i=Math.max(0,Math.floor(start/72));i<end/72+1;i++){
   const h=hump(i);if(!h||h.s<start||h.s>=end)continue
   for(const d of [-1,1]){
    const x=h.l+d*h.w*.80,p=at(h.s,x,gravelY(h.s,x))
    const mast=new T.Mesh(box,white);mast.scale.set(.033,1.07,.033);mast.position.copy(p);mast.position.y+=.535
    const pennant=new T.Mesh(box,orange);pennant.scale.set(.28,.19,.025);pennant.position.copy(p);pennant.position.y+=.97;pennant.position.x-=d*.14;pennant.rotation.y=-p.a
    flags.add(mast,pennant)
   }
  }
  }
  const chunk={start,group,forest,mounds,fine:[]};chunks.push(chunk)
  // Town always supplies its own sidewalks, lane markings and scenery.
  // The coast is shared with non-traffic modes, so it still needs both.
  const paved=terrainKey==='town'&&streets(start)
  for(const d of [-1,1]){
   for(let s=start;s<end;s+=4){
    const a=-at(s).a
    const k=at(s).k
    if(d*signOffset(s,k,false,dirt)>0){
     const obj=new T.Group(),pole=new T.Mesh(box,steel),face=new T.Mesh(plane,arrow)
     pole.scale.set(.07,1.71,.07);pole.position.set(0,.853,-.055)
     face.scale.set(.88,.88,1);face.position.y=1.95
     face.rotation.set(0,.09*d,d>0?Math.PI:0)
     for(const m of [pole,face]){m.layers.enable(1);m.castShadow=true;obj.add(m)}
     obj.userData.road=true;group.add(obj)
     posts.push({obj,s,d,a,ground:at(s,d*9.45,rise(s,d*9.45)),street:at(s,d*6.08)})
    }
   }
   if(paved)continue
   const terrain=(s,l)=>rise(s,l)-(dirt?0:clamp(min(s-900,1300-s)/4,0,1)*1.1)
   strip(sand,[6.26,7.1,8,9,10,11,12,14,16,18,19,20,21,22,23,24,25,26].map(a=>[a*d,a===6.26?-.013:0]),terrain,5)
   strip(bank,[26,27,28,30,32,34,36,39,44,51,58,64,69,74].map(a=>[a*d,0]),terrain,7)
   strip(line,[[d*5.07,.014],[d*5.21,.014]],flat)
   for(const item of features(start,dirt)){
    if(item.side!==d)continue
    const {s,l,kind,w,h,t,a,r}=item,y=rise(s,l),p=at(s,l,y)
    if(kind==='rock'){
     add(boulder,bank,at(s,l,y+.45),r,1.48,2.08,-p.a,.07,d*.13)
    }else{
     const mature=grove(s)*(.8+.2*sin(s*49))
     const tall=h+10.8*mature
     add(trees[t][0],leaf,at(s,l,y-.2),w,tall,w,a,0,0,true)
     add(core,bark,at(s,l,y+tall*.174),r,tall*.4,r,a)
    }
    const size=kind==='rock'?3.7:w*.72
    add(plane,shadow,at(s,l,y+.055),size,size*1.25,1,-p.a,-Math.PI/2+Math.atan(p.grade),p.bank)
   }
   for(let i=0;i<(fast?254:162);i++){
    const s=start+(i+(.5+.47*sin(i*123.86+start+d)))*200/(fast?254:162)
    if(bridge(s)>.04||s>3574)continue
    const l=d*(6.66+.65*(1+sin(i*7.263+start))+.95*(1+cos(i*57.4))+(i%3===0?6.75+6.2*sin(i*6.046+d):0))
    if(abs(l)>edge(s,dirt))continue
    const h=.18+.125*sin(i*73.42)+.19*(1+sin(s*.41+d*3))
    add(grassBlade,thatch,at(s,l,rise(s,l)-.081),.52+h,h,.67+h,i*53)
   }
   // Low ferns, saplings and a broken treeline follow the hillside beyond the
   // driveable verge. Local sampling keeps collision locations deterministic.
   // Low, soft brush breaks up the grass verge without adding hidden obstacles.
   for(let i=0;i<79;i++){
    const s=start+i*2.48+.51*cos(i*47+d),spread=.5+.5*sin(s*.64+d)
    if(bridge(s)>.01||s>3480||sin(s*.086+d)<-.58)continue
    const l=d*(8.9+4.3*spread+.87*cos(s*.34))
    if(abs(l)>edge(s,dirt)-1)continue
    const h=.43+.73*spread+.24*sin(s*.52)
    add(trees[(i+1)%4][0],leaf,at(s,l,rise(s,l)-.17),h*2.85,h,h*2.55,i*3.71)
    add(grassBlade,thatch,at(s,l-.64*d,rise(s,l-.64*d)-.091),1.26*h,.72*h,1.56*h,i*2)
   }
   for(let i=0;i<52;i++){
    const s=start+i*3.79+.95*sin(i*34+start),u=.5+.5*sin(s*.917+d),v=.5+.5*cos(s*.226-d)
    if(bridge(s)>.01||s>3520||(!dirt&&d<0&&v<.47))continue
    const l=d*(edge(s,dirt)+.92+u*4.25),h=.69+v*2.06
    add(trees[i%4][0],leaf,at(s,l,rise(s,l)-.31),h*1.44,h,h*1.35,i*13.6)
    if(i%2===0&&d>0){
     const far=l+9+12*v,size=9.6+u*9
     add(trees[(i+1)%4][0],leaf,at(s,far,rise(s,far)-1.38),size,size,size,i*7.31)
    }
   }
   if(dirt){
    // A broken ridge of outcrops flanks the pass. Rock faces stop at
    // the same traversable bank as the physics surface.
    for(let s=start;s<end;s+=4){
     const pass=clamp(min(s-817,1380-s)/110,0,1)
     if(pass<=0&&rnd()>.19)continue
     const r=1.75+3.2*rnd(),l=d*(edge(s,dirt)+1.1+r),p=at(s,l)
     const h=(1+rnd())*(1.1+pass*(5+3*cos(s*.073+d)))
     add(boulder,bank,at(s,l,rise(s,l)+.1),r*.8,h,3.1,-p.a,.04,d*.055)
    }
    for(let i=0;i<360;i++){
     const s=start+rnd()*200,l=d*(2.07+4.15*rnd()),r=.014+.084*rnd()**3
     if(s>3460)continue
     add(compact?chip:boulder,bank,at(s,l,gravelY(s,l)),r,r*.47,r*.9,rnd()*6)
    }
   }
   for(let i=0;i<(d>0||dirt?88:31);i++){
    const s=start+rnd()*200,l=d*(edge(s,dirt)+3.7+rnd()**1.5*(d>0?15:8))
    if(bridge(s)>.05||(!dirt&&d<0&&sin(.021*s)<.19&&grove(s)<.5))continue
    const h=5.12+rnd()**1.45*16.9+grove(s)*10,t=Math.floor(4*rnd()),y=rise(s,l)-.52
    const p=at(s,l,y),a=rnd()*Math.PI,w=h*(.81+.26*abs(sin(s)))
    if(fast||i%3||abs(l)<15)add(trees[t][0],leaf,p,w,h,w,a,0,0,h>7&&abs(l)<22&&l*Math.sin(at(s).a+.433)<0)
    if(i%2===0&&abs(l)>edge(s,dirt)+6){
     const r=.91+rnd()**1.3*3.85
     add(boulder,bank,at(s,l,y+.85),r,r*1.35,r*.87,a,.6)
    }
    if(i%2===0&&abs(l)<edge(s,dirt)+8){
     const l2=d*(edge(s,dirt)+2.4+rnd()*6),b=1.26+rnd()*2.15
     add(trees[1][0],leaf,at(s,l2,rise(s,l2)-.51),b*1.41,b,b*1.41,a)
    }
   }
  }
  if(paved)return
  for(let s=start;s<end;s+=10){
   const p=at(s,0,.018)
   add(box,line,p,.155,.008,4,-p.a,Math.atan(p.grade),p.bank)
  }
  for(const {geo,mat,items,canopy} of batches.values()){
   const mesh=new T.InstancedMesh(geo,mat,items.length)
   if(mat===bank&&geo!==chip)mesh.castShadow=true
   if(mat===thatch||mat===shadow||geo===chip)chunk.fine.push(mesh)
   if(mat===line)asphaltOnly.push(mesh)
   if(mat===leaf||mat===arrow||mat===steel||mat===bank&&geo!==chip)mesh.layers.enable(1)
   if(mat===leaf){
    if(canopy)mesh.customDepthMaterial=canopyDepth
    forest.push({mesh,canopy,lods:trees.find(t=>t[0]===geo)})
   }
   items.forEach((m,i)=>mesh.setMatrixAt(i,m));group.add(mesh)
  }
 }
 const updateSea=bay(scene,sky,fast,rock,horizon),banners=new T.Group();scene.add(banners)
 function beam(a,b,r,m){
  const delta=vec(b).sub(a)
  const mesh=new T.Mesh(new T.CylinderGeometry(r,r,delta.length(),8),m)
  mesh.position.copy(a).lerp(b,.5);mesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize());banners.add(mesh);return mesh
 }
 const span=crossing(scene),anchor=vec(at(1100))
 let island
 const finish=[]
 for(const s of [900,1800,2700,L]){
  const flag=surface(0xffffff,canvas(ctx=>{
   ctx.fillStyle='#093656';ctx.fillRect(0,0,1024,100)
   ctx.font='bold 47px Manrope,sans-serif';ctx.fillStyle='white';ctx.textAlign='center'
   ctx.fillText(s===L?'Ф И Н И Ш':'AVTOVOZOM    /    '+(s/1000).toFixed(1).replace('.',',')+' КМ',512,66)
   for(let x=0;x<5;x++)for(let y=0;y<4;y++)if((x+y)%2===0)for(let j of [0,899])ctx.fillRect(j+x*25,y*25,25,25)
  },1024,100))
  for(let d of [-1,1]){const pole=beam(at(s,d*9.45,0),at(s,d*6.16,6.9),.17,steel);if(s===L)finish.push(pole)}
  const f=new T.Mesh(new T.PlaneGeometry(18.9,1.2),flag)
  f.position.copy(at(s,0,6.2));f.rotation.y=-at(s).a;banners.add(f);if(s===L)finish.push(f)
 }
 const lightOffset=new T.Vector3(-6,8,-13),autumnTint=new T.Color().setRGB(2.2,.72,.36)
 const built=new Set()
 let rough,wasCity,wasTraffic,climate
 return {rain,asphalt,update(s,t,loading,dirt=false,car,g){
  cloudTime.value=t
  const city=!!g?.city&&!g?.highway
  if(terrainKey!==currentRoad){
   for(const chunk of chunks){
    chunk.group.removeFromParent()
    chunk.group.traverse(obj=>{
     if(obj.isInstancedMesh)obj.dispose()
     if(obj.userData.strip)obj.geometry.dispose()
    })
   }
   chunks.length=posts.length=asphaltOnly.length=gravelOnly.length=0
   built.clear();terrainKey=currentRoad
   banners.visible=currentRoad==='coast'&&!g?.city
   span.position.copy(vec(at(1100))).sub(anchor)
   if(dirt&&!gritReady){gritReady=true;refine('gravelly_sand.jpg',grit,1024)}
  }
  banners.visible=currentRoad==='coast'&&!g?.city
  const tone=g?.light||'day',night=tone==='night',warm=tone==='sunset'
  const key=tone+!!g?.autumn
  if(climate!==key){
   climate=key
   phase.value=night?2:warm?1:0
   horizon.value.setHex(night?0x415475:warm?0xffb19d:0xffffff)
   sun.color.setHex(night?0x95bdff:warm?0xff9957:0xffe6ba)
   fill.color.setHex(night?0x83acff:warm?0xe3dafa:0xd2ebff)
   scene.fog.color.setHex(night?0x162944:warm?0xffb293:0xb7cbd2)
   lightOffset.set(warm?5:-6,warm?3.6:8,-13)
   sand.color.setHex(g?.autumn?0xd78b53:0xc4c694)
   thatch.color.setHex(g?.autumn?0xffab62:0xffffff)
  }
  if(car&&g){
   // Reduce the hot spot when following another vehicle at short range.
   let clear=1
   if(g.city&&(night||warm))for(const o of g.traffic){
    const d=o.s-s
    if(d>1.2&&d<19&&Math.abs(o.l-g.l)<1.56+d*.24)clear=Math.min(clear,clamp((d-3.6)/14,.081,1))
   }
   beamLight.intensity=g.fall?0:clear*(g.light==='night'?176:g.light==='sunset'?26:0)
  }
  if(car&&beamLight.intensity){
   const heading=at(s).a+(g.yaw||0)+(g.twist||0)
   beamLight.position.set(1.92*sin(heading),.76,-1.92*cos(heading)).add(car.position)
   beamLight.target.position.set(16*sin(heading),-.61+at(s).grade*16,-16*cos(heading)).add(car.position)
  }
  span.visible=!dirt&&s>110&&s<1920
  if(span.visible&&!island){island=headland(rock,leaf,fast);scene.add(island)}
  if(island){
   island.visible=span.visible
   const centre=at(1100)
   island.position.set(centre.x,0,centre.z)
   island.rotation.y=-centre.a
  }
  // Openings in the canopy let patches of direct sun reach the car. All
  // cameras share the same lighting, including the reflection pass.
  const filter=grove(s)*(.82+.11*sin(s*.24)+.07*sin(s*.68))
  sun.intensity=(night?.52:warm?2.17:1.94)*(1-.69*filter)
  fill.intensity=(night?.74:warm?.94:1.03)*(1-.33*filter)
  scene.fog.density=(night?.0045:warm?.0035:.00295)+.00235*filter
  leaf.color.setHex(night?0x516181:warm?0xffc696:0xffffff)
  if(g?.autumn)leaf.color.multiply(autumnTint)
  leaf.color.multiplyScalar(1-.44*filter)
  span.userData.updateRail(g?.fall)
  if(car){
   sun.target.position.copy(car.position)
   sun.position.copy(car.position).add(lightOffset)
  }
  let changed=dirt!==rough||city!==wasCity||wasTraffic!==g?.city
  // Construct road sections ahead of the camera. The alternative surface
  // is built only when driving on gravel, never at an asphalt cold start.
  for(let key=Math.max(-200,Math.floor((s-200)/200)*200);key<=s+700&&key<L+200;key+=200){
   if(!built.has(key)){build(key,dirt);built.add(key);changed=true}
  }
  if(dirt)for(const c of chunks)if(c.mounds&&c.start>s-400&&c.start<s+701){c.mounds();c.mounds=null;changed=true}
  if(changed){
   rough=dirt;wasCity=city;wasTraffic=g?.city
   for(const c of chunks)for(const child of c.group.children)child.visible=!urbanAt(g,c.start)||!!child.userData.road
   for(const mesh of asphaltOnly)mesh.visible=!rough&&(!g?.city||!!mesh.userData.road)
   for(const mesh of gravelOnly)mesh.visible=rough
  }
  for(const chunk of chunks){
   const ahead=chunk.start-s
   chunk.group.visible=ahead<690&&ahead> -380
   if(!chunk.group.visible||urbanAt(g,chunk.start))continue
   for(const mesh of chunk.fine)mesh.visible=ahead<125&&ahead> -295
   for(const {mesh,canopy,lods} of chunk.forest){
    // Shrubs and distant pines don't need individual trunk rings.
    mesh.geometry=lods[compact&&(ahead>135||ahead< -335)?2:Number(canopy&&ahead<65&&ahead> -229)]
    mesh.castShadow=canopy&&leaf.visible&&ahead<47&&ahead> -218
   }
  }
  for(const post of posts){
   if(!post.obj.parent.visible)continue
   const {obj,d,a}=post,hit=g?.fallen.get(post.s)
   const paved=urbanAt(g,post.s),origin=paved?post.street:post.ground
   obj.position.copy(origin);obj.rotation.set(0,a,0,'YXZ')
   if(!hit)continue
   const t=Math.min(1.5,g.t-hit.t),progress=1-(1-t/1.5)**2
   const p=at(post.s+hit.along*progress,(paved?6.08:9.45)*d+d*2.2*progress)
   obj.position.x=p.x;obj.position.z=p.z
   obj.position.y=p.y+(paved?.15:shoulder(post.s,d*11.65,dirt))*progress+
    Math.max(0,hit.up*t-4.9*t*t)+.1*progress
   obj.rotation.set(-Math.PI*1.5*progress,a+d*progress*3.7,d*Math.PI*2*progress,'YXZ')
  }
  for(const f of finish)f.visible=!loading
  sway.value=t*1.43;updateSea(t)
 }}
}
