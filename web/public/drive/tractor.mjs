import * as T from 'three'
import {mergeGeometries} from './lib/utils/BufferGeometryUtils.js'

// Original low-loader cab and running gear inspired by a K5. Longitudinal
// coordinates in m from the load datum. No external assets or network calls.
export function tractor(){
 const out=new T.Group(),batches=new Map(),V=T.Vector3,pi=Math.PI
 out.name='K5 · low loader'
 const white=0xe3edf2,ivory=0xb6cad3,blue=0x127cbe,azure=0x47c8ec,navy=0x0b3556
 const metal=0xaac0ce,chrome=0xe3eff5,steel=0x677784,iron=0x303c47,tyre=0x151b21,trim=0x10171e,vent=0x060b10
 const glass=0x183143,mirror=0x7595a9,amber=0xff7e13,beam=0xdaf7ff,red=0xf62c16
 const pt=(x,y,s)=>new V(x,y,-s)
 function put(c,g,x=0,y=0,s=0){
  const key=c===glass||c===mirror?'glass':c===metal||c===steel||c===chrome?'metal':
   [red,amber,beam].includes(c)?'lamp':[trim,vent,iron,tyre].includes(c)?'rubber':'paint'
  if(!batches.has(key))batches.set(key,[])
  if(g.index)g=g.toNonIndexed()
  g.deleteAttribute('uv')
  const a=g.getAttribute('position'),t=new T.Color(c),tint=new Uint16Array(a.count*3)
  const cr=Math.round(t.r*65535),cg=Math.round(t.g*65535),cb=Math.round(t.b*65535)
  for(let i=0;i<tint.length;i+=3){tint[i]=cr;tint[i+1]=cg;tint[i+2]=cb}
  g.setAttribute('color',new T.BufferAttribute(tint,3,true))
  g.translate(x,y,-s)
  batches.get(key).push(g)
 }
 const box=(c,x,y,s,w,h,d)=>put(c,new T.BoxGeometry(w,h,d),x,y,s)
 const rod=(c,a,b,r,n=8)=>{
  const p=pt(...a),q=pt(...b),mid=p.clone().lerp(q,.5)
  const g=new T.CylinderGeometry(r,r,p.distanceTo(q),n)
  g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new V(0,1,0),q.sub(p).normalize()))
  put(c,g,mid.x,mid.y,-mid.z)
 }
 // Rings with rolled corners. Vertices on the shoulder are shared for a
 // continuous highlight across the painted panels and the aerodynamic roof.
 function shell(c,rows,x=0){
  const pos=[],idx=[],m=20
  for(const [k,[y,w,a,b,r]] of rows.entries()){
   for(let j=0;j<4;j++)for(let l=0;l<=4;l++){
    const angle=(j+l/4)*pi/2
    pos.push((j===1||j===2?r-w:w-r)+r*Math.cos(angle),y,-((j<2?b-r:a+r)+r*Math.sin(angle)))
   }
   if(k>0)for(let i=0;i<m;i++){
    const u=(k-1)*m+i,v=(k-1)*m+(i+1)%m
    idx.push(u,v,u+m,u+m,v,v+m)
   }
  }
  const off=(rows.length-1)*m
  for(let i=1;i<m-1;i++)idx.push(0,i+1,i,off,off+i,off+i+1)
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals()
  put(c,g,x)
 }
 // Panel vertices are given clockwise or counterclockwise in design space.
 // The visible side is selected explicitly to keep the shadow pass single-sided.
 function panel(c,points,axis,dir){
  const path=points.map(p=>pt(...p)),tri=[],base=path[0]
  for(let i=1;i<path.length-1;i++){
   const a=path[i],b=path[i+1]
   if(a.clone().sub(base).cross(b.clone().sub(base))[axis]*dir>0)tri.push(base,a,b)
   else tri.push(base,b,a)
  }
  const g=new T.BufferGeometry().setFromPoints(tri);g.computeVertexNormals();put(c,g)
 }
 const side=(c,d,x,p)=>panel(c,p.map(([s,y])=>[d*x,y,s]),'x',d)
 const face=(c,s,p)=>panel(c,p.map(([x,y])=>[x,y,s]),'z',-1)
 const disc=(c,x,y,s,r,t,n=20)=>put(c,new T.CylinderGeometry(r,r,t,n).rotateZ(-pi/2),x,y,s)
 function arch(c,d,x,y,s,r,R,w,ang=1.59){
  const points=[],idx=[]
  for(let i=0;i<=28;i++){
   const a=(i/14-1)*ang,co=Math.cos(a),si=Math.sin(a)
   for(const [depth,rad] of [[-w,r],[0,r],[0,R],[-w,R]])
    points.push(d*(x+depth),y+co*rad,-s-si*rad)
   if(i)for(let j=0;j<4;j++){
    const u=(i-1)*4+j,v=(i-1)*4+(j+1)%4
    if(d<0)idx.push(u,v,u+4,v,v+4,u+4)
    else idx.push(u,u+4,v,v,u+4,v+4)
   }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(points,3));g.setIndex(idx)
  const flat=g.toNonIndexed();flat.computeVertexNormals();put(c,flat)
 }
 const profile=(c,d,x,y,s,p)=>{
  const g=new T.LatheGeometry(p.map(([ax,rad])=>new T.Vector2(rad,ax)),36)
  g.rotateZ(-d*pi/2);put(c,g,d*x,y,s)
 }
 // Dished stamped rims, lug nuts, tyre shoulders and recessed grooves.
 function wheel(s,r,x,front=false){
  disc(iron,0,r,s,.113,2*x)
  const k=r/.505
  for(const d of [-1,1]){
   const ring=(c,p)=>profile(c,d,x,r,s,p.map(([a,b])=>[a*k,b*k]))
   const hub=(c,a,b,t)=>disc(c,d*(x+a*k),r,s,b*k,t*k,30)
   ring(tyre,[[-.165,.29],[-.175,.37],[-.17,.436],[-.145,.486],[-.125,.505],[-.076,.505],[-.072,.493],[-.066,.505],[-.005,.505],[0,.493],[.005,.505],[.066,.505],[.072,.493],[.076,.505],[.125,.505],[.145,.486],[.17,.436],[.175,.38],[.17,.337],[.158,.328],[.159,.297]])
   ring(metal,[[-.17,.296],[.155,.296],[.174,.31],[.182,.297],[.168,.272],[.121,.261],[.102,.233],[.096,.16],[.123,.137]])
   hub(steel,.065,.241,.06)
   hub(metal,.115,.148,.045)
   hub(iron,.141,.109,.012)
   hub(front?chrome:steel,.16,.092,.05)
   for(let i=0;i<10;i++){
    const a=i*pi/5
    disc(vent,d*(x+.102*k),r+.209*k*Math.cos(a),s+.209*k*Math.sin(a),.036*k,.018*k,10)
    disc(chrome,d*(x+.149*k),r+.119*k*Math.cos(a),s+.119*k*Math.sin(a),.014*k,.034*k,6)
   }
  }
 }
 // Low-profile tandem axles clear the trailer floor at 0.7 m.
 wheel(-1.42,.346,1.112);wheel(-.35,.346,1.112)
 wheel(8.41,.35,1.112);wheel(11.94,.505,1.041,true)
 box(iron,0,.643,10.8,1.21,.288,4.52)
 box(vent,0,.95,11.84,1.87,.31,2.7)
 shell(white,[[1.096,1.201,10.421,13.263,.138],[1.14,1.243,10.394,13.341,.161],
  [1.36,1.25,10.394,13.357,.166],[1.416,1.242,10.394,13.353,.166],
  [1.433,1.24,10.394,13.345,.165],[1.479,1.245,10.394,13.349,.166],
  [2.068,1.245,10.394,13.317,.145],[2.18,1.238,10.394,13.29,.149],
  [3.09,1.218,10.394,13.141,.161],[3.18,1.211,10.394,13.118,.167],
  [3.244,1.198,10.398,13.09,.17]])
 shell(white,[[3.22,1.193,10.4,13.08,.156],[3.27,1.201,10.406,13.079,.158],
  [3.57,1.173,10.43,12.934,.205],[3.69,1.16,10.443,12.826,.23],
  [3.794,1.136,10.46,12.57,.26],[3.857,1.087,10.482,12.2,.272],
  [3.883,1.018,10.531,11.72,.206],[3.885,.976,10.571,11.66,.166]])
 box(trim,0,3.888,11.375,.89,.034,.68)
 box(ivory,0,3.916,11.375,.806,.032,.614)
 // Swept panoramic windshield, visor, seals and two articulated wipers.
 const glassZ=y=>13.345-(y-2.07)*.165
 function screen(c,offset,w,y0,y1){
  const p=(x,y)=>[x,y,glassZ(y)+offset-.044*Math.pow(Math.abs(x/w),7)]
  for(let j=0;j<16;j++){
   const a=w*(j/8-1),b=a+w/8,bottom=x=>y0+.046*(x/w)**4
   panel(c,[p(a,bottom(a)),p(b,bottom(b)),p(b,y1),p(a,y1)],'z',-1)
  }
 }
 screen(trim,0,1.186,2.054,3.179);screen(glass,.009,1.137,2.206,3.113)
 shell(trim,[[3.107,1.16,13.041,13.24,.083],[3.139,1.19,13.031,13.261,.097],[3.275,1.163,13.02,13.198,.077],[3.295,1.117,13.024,13.177,.069]])
 for(const x of [-.52,.519]){
  rod(trim,[x+.242,2.106,13.362],[x-.082,2.257,13.35],.017)
  rod(trim,[x-.461,2.234,13.344],[x+.35,2.287,13.34],.016)
 }
 for(const x of [-.343,0,.343]){
  box(iron,x,3.418,13.019,.088,.075,.05)
  box(amber,x,3.425,13.051,.064,.053,.024)
 }
 put(trim,new T.CylinderGeometry(.028,.057,.071,13),0,3.629,12.825)
 rod(iron,[0,3.646,12.825],[0,4.021,12.773],.008)
 // Lower cab, K5-style grille with recessed slats and paired projectors.
 shell(white,[[.281,1.149,12.687,13.328,.111],[.313,1.206,12.66,13.379,.116],
  [.606,1.221,12.65,13.403,.146],[.66,1.241,12.65,13.399,.154],[.835,1.247,12.65,13.398,.174],
  [1.093,1.247,12.653,13.363,.166],[1.138,1.233,12.688,13.343,.177]])
 box(iron,0,.283,13.189,2.21,.08,.328)
 face(vent,13.406,[[-.654,.411],[.654,.411],[.595,.687],[-.595,.687]])
 box(metal,0,.543,13.423,1.268,.018,.023)
 shell(trim,[[.731,.609,13.357,13.413,.01],[.759,.62,13.337,13.413,.019],[1.649,.874,13.297,13.413,.036],[1.728,.894,13.302,13.413,.039]])
 box(white,0,1.894,13.317,.827,.185,.087)
 box(iron,0,.637,13.424,.579,.135,.066)
 face(vent,13.414,[[-.624,.739],[.624,.739],[.939,1.807],[.627,1.756],[0,1.734],[-.627,1.756],[-.939,1.807]])
 for(let j=0;j<10;j++){
  const w=.596+.029*j,y=.795+.099*j
  box(iron,0,y,13.432,2*w,.038,.039)
  if(j>6)for(const d of [-1,1]){
   box(metal,d*.365,y+.008,13.457,.28,.024,.021)
   rod(metal,[d*.59,y+.008,13.458],[d*(w-.02),y+.055,13.451],.013)
  }
 }
 for(let i=-3;i<=3;i++)box(trim,i*.161,1.168,13.42,.02,.774,.018)
 face(metal,13.473,[[-.121,1.542],[.121,1.542],[.081,1.355],[0,1.319],[-.081,1.355]])
 face(trim,13.477,[[-.101,1.524],[.101,1.524],[.066,1.374],[0,1.34],[-.066,1.374]])
 face(metal,13.48,[[-.047,1.476],[-.001,1.502],[.042,1.478],[.025,1.44],[-.034,1.437]])
 face(chrome,13.482,[[-.051,1.501],[.016,1.495],[.067,1.468],[.038,1.459],[-.009,1.47]])
 for(const d of [-1,1]){
  box(iron,d*.981,1.133,13.338,.377,.164,.154)
  const head=(c,z,p)=>face(c,z,p.map(([x,y])=>[d*x,y]))
  head(trim,13.418,[[.726,.989],[1.18,1.057],[1.18,1.252],[.806,1.232]])
  head(metal,13.423,[[.759,1.023],[1.155,1.078],[1.155,1.226],[.829,1.206]])
  head(beam,13.43,[[.799,1.06],[.968,1.08],[.969,1.191],[.841,1.177]])
  for(const [r,z,c] of [[.075,13.431,iron],[.058,13.44,mirror],[.035,13.459,beam]])
   put(c,new T.CylinderGeometry(r,r,.02,22).rotateX(pi/2),d*1.072,1.149,z)
  head(trim,13.405,[[.81,.453],[1.111,.474],[1.143,.617],[.74,.603]])
  put(metal,new T.CylinderGeometry(.048,.048,.02,16).rotateX(pi/2),d*1.049,.545,13.423)
  box(white,d*1.161,1.147,13.34,.08,.216,.088)
  box(amber,d*1.179,1.16,13.389,.032,.124,.068)
 }
 for(const d of [-1,1]){
  // Fuel tank saddles, fuel cap and under-run rails.
  box(iron,d*.896,.548,9.971,.593,.426,1.986)
  shell(metal,[[.213,.204,8.946,10.911,.09],[.254,.273,8.914,10.935,.106],[.327,.291,8.901,10.949,.109],[.66,.291,8.901,10.949,.109],[.754,.277,8.917,10.936,.109],[.806,.207,8.95,10.909,.083]],d*.908)
  for(const s of [9.245,10.483]){
   box(iron,d*1.196,.504,s,.043,.489,.084)
   box(steel,d*1.218,.504,s,.008,.453,.051)
   for(const y of [.311,.697])disc(metal,d*1.223,y,s,.018,.018,6)
  }
  disc(iron,d*1.204,.627,10.742,.084,.031)
  disc(steel,d*1.224,.627,10.742,.067,.018)
  for(const y of [.285,.549])box(metal,d*1.168,y,4.061,.054,.129,5.936)
  for(const s of [1.276,3.11,4.906,6.773]){
   box(iron,d*1.104,.52,s,.084,.54,.075)
   box(steel,d*.903,.567,s,.401,.092,.101)
   box(vent,d*1.206,.534,s,.04,.089,.155)
   box(amber,d*1.233,.534,s,.025,.056,.12)
  }
  box(iron,d*.931,.548,2.038,.355,.388,1.541)
  box(iron,d*.931,.548,6.006,.355,.388,1.968)
  for(const s of [-1.42,-.35,8.41]){
   box(tyre,d*1.09,.353,s-.404,.322,.474,.028)
   box(iron,d*.81,.479,s,.254,.281,.399)
   box(steel,d*1.09,.526,s-.421,.293,.034,.01)
   arch(iron,d,1.269,.318,s,.381,.397,.264)
  }
  // Front wheel well, lower apron and access steps.
  arch(vent,d,1.253,.505,11.94,.548,.619,.325)
  arch(white,d,1.269,.505,11.94,.602,.684,.251)
  arch(ivory,d,1.263,.505,11.94,.668,.699,.068,1.36)
  box(tyre,d*1.1,.33,11.341,.339,.415,.047)
  box(iron,d*1.08,.696,11.085,.258,.822,.366)
  side(white,d,1.233,[[10.92,.296],[11.273,.296],[11.273,.563],[11.396,.905],[11.558,1.119],[10.92,1.119]])
  side(vent,d,1.236,[[10.992,.4],[11.122,.4],[11.122,.958],[10.992,.958]])
  box(iron,d*1.019,.746,12.877,.348,.855,.418)
  side(vent,d,1.253,[[12.579,.355],[13.179,.355],[13.179,1.135],[12.406,1.135],[12.579,.698]])
  for(let i=0;i<3;i++){
   const y=.371+i*.269
   box(steel,d*1.208,y,12.876,.188,.067,.541)
   box(metal,d*1.31,y+.02,12.876,.024,.029,.55)
   for(let j=0;j<6;j++)box(vent,d*1.252,y+.035,12.666+.086*j,.102,.008,.035)
  }
  box(white,d*1.198,.754,13.189,.111,.841,.089)
  box(amber,d*1.257,1.126,12.579,.034,.062,.102)
  // Side glazing sits on a lightly crowned outer seal.
  const window=(c,offset,points)=>panel(c,points.map(([s,y])=>[d*(1.255+offset-.022*Math.max(0,y-2.116)),y,s]),'x',d)
  window(trim,0,[[11.466,2.09],[11.49,2.02],[11.573,1.953],[12.265,1.941],[13.071,2.186],[13.102,2.257],[12.97,3.01],[12.848,3.086],[11.542,3.086],[11.466,2.999]])
  window(glass,.005,[[11.539,2.105],[11.601,2.037],[12.247,2.022],[13.018,2.242],[12.906,2.963],[12.839,3.009],[11.539,3.009]])
  window(trim,.011,[[12.684,2.134],[12.722,2.154],[12.623,3.026],[12.585,3.026]])
  // Inset door perimeter, handle, badges and fleet graphics.
  box(steel,d*1.247,1.643,11.378,.009,.957,.012)
  rod(steel,[d*1.25,2.086,11.378],[d*1.228,3.118,11.378],.006)
  box(iron,d*1.252,1.722,11.535,.032,.226,.103)
  box(metal,d*1.272,1.733,11.54,.029,.16,.038)
  disc(chrome,d*1.273,1.65,11.54,.012,.01)
  side(navy,d,1.25,[[10.529,1.232],[12.812,1.232],[13.086,1.411],[12.938,1.471],[10.529,1.471]])
  side(blue,d,1.253,[[10.529,1.457],[12.603,1.457],[13.096,1.753],[13.096,1.832],[10.529,1.657]])
  side(azure,d,1.257,[[10.529,1.681],[13.096,1.849],[13.096,1.905],[10.529,1.794]])
  for(const s of [10.66,10.766,10.872])side(ivory,d,1.246,[[s,2.188],[s+.054,2.188],[s+.179,2.987],[s+.127,2.987]])
  box(iron,d*1.25,1.023,11.054,.023,.068,.182)
  // Two-piece aerodynamic mirror and its gantry.
  rod(iron,[d*1.223,2.146,12.862],[d*1.478,2.255,12.861],.038)
  rod(iron,[d*1.205,3.055,12.799],[d*1.47,3.065,12.868],.034)
  rod(trim,[d*1.47,2.245,12.871],[d*1.47,3.07,12.871],.026)
  for(const [lo,hi] of [[2.201,2.425],[2.442,3.018]]){
   shell(trim,[[lo,.071,12.75,12.861,.029],[lo+.041,.118,12.717,12.909,.048],[hi-.044,.118,12.717,12.909,.048],[hi,.088,12.75,12.865,.032]],d*1.477)
   box(mirror,d*1.478,(lo+hi)/2,12.717,.182,hi-lo-.083,.018)
  }
  // Rear corner aerodynamic blades and pressed ribs. Both visible from ramps.
  shell(white,[[1.16,.033,9.834,10.605,.022],[1.206,.064,9.8,10.63,.044],[3.54,.062,9.8,10.63,.046],[3.731,.055,9.941,10.63,.04],[3.811,.033,10.151,10.604,.023]],d*1.16)
  box(navy,d*1.226,1.348,10.151,.014,.232,.6)
  box(blue,d*1.226,1.56,10.151,.016,.192,.6)
  box(azure,d*1.226,1.737,10.151,.018,.114,.6)
  box(steel,d*1.079,2.229,10.349,.06,1.932,.078)
  for(const y of [1.391,2.45,3.007]){
   box(iron,d*1.009,y,10.313,.242,.07,.086)
   disc(steel,d*1.113,y,10.311,.031,.042)
  }
  box(iron,d*.904,3.586,10.389,.231,.102,.13)
  box(red,d*.904,3.586,10.32,.185,.061,.016)
 }
 // Back-of-cab embossing, air intake stack and coiled service leads.
 for(let i=0;i<12;i++){
  box(ivory,-.809+i*.14,2.288,10.385,.082,2.13,.06)
 }
 box(navy,0,2.745,10.375,1.47,.4,.071)
 box(iron,-.89,2.24,10.279,.18,2.18,.217)
 box(trim,-.89,3.249,10.234,.277,.359,.216)
 for(let j=0;j<5;j++)box(steel,-.89,3.129+.058*j,10.121,.233,.018,.018)
 box(steel,0,1.126,10.116,1.938,.085,.482)
 for(let i=0;i<8;i++)box(iron,0,1.173,9.932+i*.049,1.76,.02,.018)
 for(const [x,c] of [[-.49,red],[-.18,trim],[.118,amber]]){
  let last=[x,1.972,10.341]
  for(let i=1;i<=24;i++){
   const u=i/24,a=i*pi/2
   const p=[x+.049*Math.sin(a),1.972-.79*u-.17*Math.sin(u*pi)+.049*Math.cos(a),10.341-.79*u]
   rod(c,last,p,.015,5);last=p
  }
 }
 // Hydraulic two-deck trailer. All the hardware is outboard of the
 // lower-deck wheel channels, so it clears the vehicle envelope.
 box(iron,0,.615,-2.812,2.48,.239,.37)
 box(steel,0,.337,-2.975,2.432,.129,.128)
 box(iron,0,.699,-3.026,.705,.219,.111)
 box(white,0,.691,-3.085,.569,.15,.012)
 box(iron,0,.947,-3.003,.612,.052,.091)
 for(let i=0;i<7;i++)box(steel,-.238+i*.079,.816,-3.008,.021,.221,.083)
 for(const d of [-1,1]){
  // Rear apron, bar, sealed light clusters and ramp hinges.
  box(iron,d*.82,.492,-2.953,.102,.297,.079)
  box(red,d*.942,.341,-3.048,.419,.063,.013)
  box(white,d*.437,.341,-3.048,.41,.063,.013)
  box(trim,d*.826,.692,-3.008,.689,.187,.126)
  box(steel,d*.826,.795,-3.02,.718,.021,.144)
  box(beam,d*.44,.695,-3.059,.092,.102,.045)
  for(let j=0;j<3;j++){
   for(let k=0;k<3;k++)box(j===2?amber:red,d*(.573+.207*j+.046*k),.702,-3.089,.031,.079,.012)
  }
  for(const x of [.436,1.191]){
   disc(iron,d*x,.866,-3.004,.071,.091)
   disc(metal,d*(x+.041),.866,-3.004,.046,.022)
  }
  for(const u of [-2.73,2.84,8.85]){
   const k=u<0?-.45:1
   box(iron,d*1.303,1.08,u,.171,.288,.284)
   box(steel,d*1.303,3.021,u,.175,.305,.224)
   box(navy,d*1.364,2.096,u,.04,1.576,.088)
   for(const y of [1.079,2.971]){
    disc(navy,d*1.365,y,u,.13,.073)
    disc(steel,d*1.401,y,u,.083,.035)
    disc(metal,d*1.431,y,u,.049,.038,6)
   }
   rod(navy,[d*1.371,1.072,u],[d*1.371,2.487,u+k*.376],.051)
   rod(chrome,[d*1.371,2.483,u+k*.375],[d*1.371,3.06,u+k*.528],.028)
   for(const f of [.044,.941,.992])rod(steel,[d*1.371,1.072+1.415*f,u+k*.376*f],[d*1.371,1.119+1.415*f,u+k*.376*f+.0125],.06)
   const end=u+k*.528
   box(navy,d*1.33,3.114,end,.138,.204,.136)
   disc(metal,d*1.399,3.063,end,.048,.051,10)
   if(u<0){
    box(iron,d*1.285,.893,-3.179,.158,.177,.473)
    disc(metal,d*1.355,.904,-3.387,.061,.051,10)
    box(amber,d*1.283,.907,-3.418,.111,.083,.023)
   }
   for(let j=0;j<3;j++)box(amber,d*1.356,1.742+.36*j,u,.032,.143,.061)
  }
  // Reverse work light and high-level markers at both ends of the upper rail.
  box(iron,d*1.285,3.067,-2.934,.173,.11,.17)
  box(beam,d*1.285,3.067,-3.024,.141,.07,.017)
  box(iron,d*1.264,3.156,-2.978,.185,.207,.136)
  box(red,d*1.274,3.155,-3.065,.119,.144,.049)
  box(iron,d*1.267,3.242,9.407,.171,.113,.142)
  box(amber,d*1.337,3.243,9.407,.042,.077,.096)
  // Side rails, perforated ramps, rope tie-downs and gussets.
  for(let i=0;i<27;i++){
   const z=-2.668+i*.455
   box(navy,d*1.333,3.171,z,.021,.063,.16)
   box(steel,d*1.314,1.027,z,.059,.034,.129)
  }
  box(metal,d*1.33,3.268,3.221,.017,.022,12.464)
  box(steel,d*1.29,.725,3.25,.09,.042,12.439)
  for(let i=0;i<6;i++){
   const z=-2.566+i*2.305
   box(iron,d*1.349,.753,z,.035,.125,.198)
   box(amber,d*1.373,.751,z,.024,.067,.156)
   side(navy,d,1.326,[[z-.167,3.069],[z+.167,3.069],[z,2.944]])
   box(steel,d*1.258,3.412,z,.031,.245,.039)
  }
  for(const z of [-2.52,-.641,1.352,3.456,5.462,7.236,9.19]){
   box(iron,0,.59,z,2.296,.084,.105)
   box(steel,d*.792,3.213,z,.916,.059,.148)
   box(steel,d*1.267,3.342,z,.085,.163,.089)
  }
 }
 for(const z of [-2.717,2.85,8.835]){
  box(steel,0,3.093,z,2.229,.121,.16)
  box(iron,0,3.028,z,2.501,.029,.168)
 }
 // Underside wiring tray, fifth-wheel supply and flexible ends of the coils.
 box(iron,0,.817,9.656,1.195,.241,.422)
 box(iron,0,1.093,9.524,1.38,.221,.209)
 box(steel,0,1.924,10.316,1.273,.162,.15)
 for(const x of [-.49,-.18,.118]){
  box(trim,x,1.244,9.573,.103,.127,.123)
  box(steel,x,1.96,10.239,.086,.089,.069)
 }
 // Batch by finish rather than component. A single indexed texture atlas
 // holds all nameplates, including rear lettering seen during loading.
 const finish={
  rubber:{metalness:.03,roughness:.83},metal:{metalness:.69,roughness:.32},
  glass:{metalness:.59,roughness:.138,envMapIntensity:1.34},paint:{metalness:.24,roughness:.26}
 }
 for(const [key,list] of batches){
  const mat=key==='lamp'?new T.MeshBasicMaterial({vertexColors:true}):new T.MeshStandardMaterial({...finish[key],vertexColors:true})
  const mesh=new T.Mesh(mergeGeometries(list),mat)
  mesh.name='K5 '+key;mesh.castShadow=key!=='lamp';mesh.receiveShadow=true
  out.add(mesh)
 }
 const art=document.createElement('canvas')
 art.width=512;art.height=512
 const pen=art.getContext('2d');pen.scale(.5,.5)
 pen.textAlign='center';pen.textBaseline='middle'
 const labels=[]
 function lettering(row,bg,fg,font,txt){
  pen.fillStyle=bg;pen.fillRect(0,row*256,1024,256)
  pen.fillStyle=fg;pen.font=font;pen.fillText(txt,512,row*256+134,928)
 }
 lettering(0,'#065585','#efffff','800 170px Manrope, sans-serif','avtovozom')
 lettering(1,'#dce7ed','#233a4b','italic 900 201px sans-serif','KAMAZ')
 lettering(2,'#0b1b25','#efffff','800 156px Manrope,sans-serif','avtovozom')
 lettering(3,'#105884','#eefbff','800 140px Manrope,sans-serif','ПРИМОРЬЕ')
 pen.fillStyle='#48d2ff';pen.fillRect(0,229,1024,21)
 function badge(row,x,y,s,w,h,rot=0){
  const g=new T.PlaneGeometry(w,h),uv=g.getAttribute('uv')
  for(let j=0;j<uv.count;j++)uv.setY(j,(3-row+.014+.972*uv.getY(j))*.25)
  labels.push(g.rotateY(rot).translate(x,y,-s))
 }
 badge(0,0,2.745,10.339,1.446,.376)
 badge(1,0,1.894,13.365,.812,.177,pi)
 badge(2,0,.637,13.462,.536,.123,pi)
 badge(2,0,.69,-3.096,.552,.134)
 for(const d of [-1,1])badge(3,d*1.263,1.368,12.015,.817,.191,d*pi/2)
 const map=new T.CanvasTexture(art);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
 const logo=new T.Mesh(mergeGeometries(labels),new T.MeshStandardMaterial({map,roughness:.47}))
 logo.name='K5 plates';out.add(logo)
 // Small feathered tyre contact shadows below the broad trailer shadow.
 const alpha=new Uint8Array(32*32*4),patches=[]
 for(let i=0;i<1024;i++){
  const x=(i%32-15.5)/16,y=(Math.floor(i/32)-15.5)/16
  alpha[i*4+3]=Math.round(217*Math.max(0,1-x*x-y*y)**2)
 }
 const patch=new T.DataTexture(alpha,32,32)
 patch.magFilter=T.LinearFilter;patch.minFilter=T.LinearFilter;patch.needsUpdate=true
 for(const [s,x] of [[-1.42,1.112],[-.35,1.112],[8.41,1.112],[11.94,1.041]]){
  for(const d of [-1,1])patches.push(new T.PlaneGeometry(.768,.972).rotateX(-pi/2).translate(d*x,.043,-s))
 }
 const contact=new T.Mesh(mergeGeometries(patches),new T.MeshBasicMaterial({map:patch,transparent:true,depthWrite:false}))
 contact.name='K5 contact';contact.renderOrder=1;out.add(contact)
 return out
}
