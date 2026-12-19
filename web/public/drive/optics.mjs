// Optical sections in local metres, measured on the eight source meshes.
// Shade the lens itself, so light never floats in front of a lamp or
// remains suspended when a rear quarter panel crumples.
const outlines={
 corolla:`
   float sill=.932-.061*smoothstep(.34,.49,x)+.025*smoothstep(.56,.77,x);
   float crest=.951+.032*smoothstep(.305,.52,x)-.02*smoothstep(.68,.769,x);
   float returnBar=band(x,.704+(.946-y)*.42,.011)*inside(y,.883,.974);
   tail=max(max(band(y,sill+.006,.009),band(y,crest-.007,.007)*inside(x,.352,.72)),returnBar);
   stopCell=inside(x,.438,.706)*inside(y,sill+.016,crest-.023);
   clearCell=inside(x,.414,.57)*band(y,sill+.023,.009);
   joint=band(x,.586,.0045);
 `,
 g20:`
   float led=.818-.026*x+.055*smoothstep(.65,.739,x);
   tail=max(band(y,led,.011),band(x,.742-.21*(y-.855),.011)*inside(y,.847,.931));
   stopCell=inside(x,.446,.775)*max(band(y,led+.019,.011),inside(x,.69,.755));
   clearCell=inside(x,.331,.455)*band(y,.825,.006);
   joint=band(x,.56,.003);
 `,
 su7:`
   float lineY=.864+.014*smoothstep(.6,.8,x);
   tail=max(band(y,lineY,.007),band(y,.935-.050*smoothstep(.56,.846,x),.009)*inside(x,.429,.833));
   stopCell=inside(x,.43,.809)*inside(y,.873,.928);
   clearCell=inside(x,.501,.635)*band(y,.898,.007);
 `,
 univ:`
   float lineY=.936-.011*x;
   tail=max(band(y,lineY,.006),band(y,.912-.035*smoothstep(.41,.708,x),.008)*inside(x,.473,.788));
   stopCell=inside(x,.46,.794)*inside(y,.886,.942);
   clearCell=inside(x,.543,.64)*band(y,.913,.008);
   joint=band(x,.656,.004);
 `,
 jetour:`
   float led=1.133-.015*smoothstep(.54,.82,x);
   tail=max(band(y,led,.01),max(band(y,1.096-.035*smoothstep(.43,.84,x),.006),band(x,.855-.17*(y-.984),.009)));
   stopCell=inside(x,.53,.91)*inside(y,1.03,1.121);
   clearCell=inside(x,.403,.526)*band(y,1.107,.009);
   joint=band(x,.688,.004);
 `,
 haval:`
   float outer=.819-.049*(1.-smoothstep(.952,1.024,y));
   tail=max(max(band(y,1.119,.012),band(x,.65,.01)*inside(y,.972,1.12)),max(band(x,outer,.013),band(y,.956,.012)*inside(x,.676,.832)));
   stopCell=inside(x,.63,.862)*inside(y,.958,1.109);
   clearCell=inside(x,.515,.612)*band(y,1.089,.012);
   joint=band(x,.613,.005);
 `,
 tank:`
   float edge=abs(x-.698);
   tail=max(band(edge,.052,.013)*inside(y,.887,1.142),band(abs(y-1.015),.12,.011)*inside(edge,0.,.06));
   stopCell=inside(edge,0.,.046)*inside(y,.92,1.13);
   clearCell=inside(edge,0.,.042)*band(y,.948,.013);
   flutes=.5+.5*cos(419.*y);
 `,
 m4:`
   diffuseColor.a=.93;
   float led=.897-.053*smoothstep(.61,.738,x);
   tail=max(band(y,led,.011),band(x,.778,.011)*inside(y,.836,.93));
   stopCell=inside(x,.417,.798)*max(band(y,led+.018,.009),inside(x,.73,.769));
   clearCell=inside(x,.417,.579)*band(y,.88,.007);
   joint=band(x,.627,.003);
 `
}
export function optics(mat,id,traffic=false){
 if(!mat||!outlines[id])return ()=>{}
 // Explicit shader key avoids sharing a model's local light coordinates.
 mat.userData.driveOptics=true
 const compile=mat.onBeforeCompile
 const lamp={value:[0,0]}
 mat.customProgramCacheKey=()=>id+(traffic?'-lane':'-rear')
 mat.onBeforeCompile=(s,renderer)=>{
  compile.call(mat,s,renderer)
  s.uniforms.driveLamp=lamp
  s.vertexShader='varying vec3 lampCoord;\n'+s.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   lampCoord=position;
  `)
  s.fragmentShader=`
   varying vec3 lampCoord;
   uniform vec2 driveLamp;
   float band(float p,float q,float w){
    float aa=clamp(.55*fwidth(p),.001,.012);
    return 1.-smoothstep(max(0.,w-aa),w+aa,abs(p-q));
   }
   float inside(float p,float lo,float hi){
    return smoothstep(lo-.002,lo+.002,p)*(1.-smoothstep(hi-.002,hi+.002,p));
   }
  `+s.fragmentShader.replace('#include <emissivemap_fragment>',`
   #include <emissivemap_fragment>
   if(lampCoord.z>1.54 && lampCoord.y>.67 ${traffic?'&& trim>4.5 && trim<5.5':''}){
    float x=abs(lampCoord.x),y=lampCoord.y;
    float tail=0.,stopCell=0.,clearCell=0.,joint=0.;
    float flutes=.5+.5*cos(414.*x-79.*y);
    ${outlines[id]}
    if(y>1.23){tail=.19;stopCell=1.;clearCell=0.;}
    float scallop=mix(.74,1.,flutes);
    float silver=clearCell*(1.-tail);
    float frame=1.-joint*.95;
    float cell=stopCell*(.65+.35*flutes);
    vec3 smoked=mix(vec3(.055,.003,.005),vec3(.32,.001,.006),.27*flutes+cell*.43+tail*.29);
    diffuseColor.rgb=mix(smoked,vec3(.42,.415,.404)*scallop,silver)*frame;
    roughnessFactor=.182;
    metalnessFactor=.21;
    float core=tail*(.94+.06*scallop);
    float brakeLight=(core*.46+cell*1.55+.075)*driveLamp.x;
    totalEmissiveRadiance=frame*(vec3(1.,.007,.006)*(core*1.54+brakeLight*2.65+.025*scallop)*(1.-silver)+vec3(.88,.94,1.)*silver*(.18+3.12*driveLamp.y));
   }
  `)
 }
 return (brake,reverse=false)=>{lamp.value[0]=brake?1:0;lamp.value[1]=reverse?1:0}
}
// Body-space trim on the two baked utility vehicles. Their maps include
// a flat rear panel, so the glazing, louvres and lamps follow the skin.
export function utilityLights(base,type){
 const m=base.clone(),brake={value:0},bus=type===2
 m.tailSignal=on=>{brake.value=on?1:0}
 m.customProgramCacheKey=()=>bus?'transit':'cargo'
 m.onBeforeCompile=s=>{
  s.uniforms.stopping=brake
  s.vertexShader='varying vec3 panelCoord;\n'+s.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   panelCoord=position;
  `)
  s.fragmentShader=`
   varying vec3 panelCoord;
   uniform float stopping;
   float insetLens(vec2 p,float x,float y,float w,float h,float radius){
    vec2 d=abs(p-vec2(x,y))-vec2(w,h)+radius;
    float edge=length(max(d,0.))+min(max(d.x,d.y),0.)-radius;
    float px=clamp(.56*fwidth(edge),.003,.03);
    return 1.-smoothstep(-px,px,edge);
   }
  `+s.fragmentShader.replace('#include <emissivemap_fragment>',`
   #include <emissivemap_fragment>
   float x=abs(panelCoord.x),y=panelCoord.y*.5+.5;
   vec2 p=vec2(x,y);
   if(panelCoord.z>${bus?'.924':'.85'} && y>.126){
    vec3 ink=vec3(.013,.018,.026);
    vec3 glass=mix(vec3(.006,.015,.026),vec3(.071,.119,.165),smoothstep(.49,.93,y));
    float optic=0.,red=0.,stop=0.,white=0.;
    ${bus?`
     float frame=insetLens(p,0.,.728,.963,.213,.06);
     vec3 panel=mix(vec3(.009,.141,.232),vec3(.02,.314,.415),y);
     diffuseColor.rgb=mix(panel,ink,frame);
     float windowPane=insetLens(p,0.,.736,.901,.169,.033);
     diffuseColor.rgb=mix(diffuseColor.rgb,glass*(.89+.11*sin(365.*y)),windowPane);
     roughnessFactor=mix(.34,.142,frame);
     diffuseColor.rgb=mix(diffuseColor.rgb,ink,insetLens(p,0.,.342,.712,.117,.021));
     float grille=insetLens(p,0.,.342,.689,.102,.01);
     diffuseColor.rgb+=vec3(.106,.133,.16)*grille*smoothstep(.3,.6,cos(y*293.));
     diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.574,.617,.671),insetLens(p,0.,.152,1.1,.047,.006));
     diffuseColor.rgb=mix(diffuseColor.rgb,ink,insetLens(p,0.,.171,.272,.032,.01));
     diffuseColor.rgb+=vec3(.34,.48,.55)*insetLens(p,0.,.493,.724,.006,.005);
     float marker=insetLens(p,.777,.921,.087,.008,.007);
     optic=insetLens(p,.837,.344,.084,.119,.034);
     red=marker+max(insetLens(p,.837,.411,.059,.026,.018),insetLens(p,.837,.279,.059,.021,.016));
     stop=insetLens(p,.837,.36,.061,.019,.014)+insetLens(p,0.,.925,.25,.008,.005);
     white=insetLens(p,.837,.317,.052,.009,.005);
    `:`
     float hatch=insetLens(p,0.,.574,.728,.333,.079);
     float pane=insetLens(p,0.,.708,.596,.156,.063);
     diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.447,.46),hatch);
     diffuseColor.rgb=mix(diffuseColor.rgb,ink,insetLens(p,0.,.706,.633,.178,.069));
     diffuseColor.rgb=mix(diffuseColor.rgb,glass,pane);
     roughnessFactor=mix(.35,.16,pane);
     diffuseColor.rgb=mix(diffuseColor.rgb,ink,insetLens(p,0.,.381,.296,.058,.012));
     diffuseColor.rgb=mix(diffuseColor.rgb,ink,insetLens(p,0.,.484,.176,.017,.012));
     optic=insetLens(p,.685,.556,.073,.143,.029);
     red=max(insetLens(p,.685,.649,.053,.035,.018),insetLens(p,.685,.451,.052,.021,.013));
     stop=insetLens(p,.685,.575,.052,.035,.01)+insetLens(p,0.,.892,.21,.01,.008);
     white=insetLens(p,.685,.509,.051,.014,.009);
    `}
    float rib=.88+.12*cos(y*493.);
    diffuseColor.rgb=mix(diffuseColor.rgb,ink,optic);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.36,.003,.006)*rib,max(red,stop));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.46,.47),white);
    totalEmissiveRadiance=vec3(1.,.008,.004)*(red*(.87+stopping*.58)+stop*(.065+3.8*stopping))*rib;
   }
  `)
 }
 return m
}
