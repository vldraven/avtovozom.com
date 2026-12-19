// Planar, assisted handling. The path follower handles road curvature.
// On top of it, integrate the slip angle and the angular momentum about
// the car's mass centre. Forces are divided by mass (m/s²), inertia by kg.
const {abs,max,min,sin,cos,tanh,exp,atan2}=Math
const sat=t=>min(1,max(0,t))
const smooth=t=>sat(t)**2*(3-2*sat(t))
const wrap=t=>atan2(sin(t),cos(t))
// Wheelbase, front load fraction, radius of gyration squared, peak
// friction, power sent through rear tyres, steering sensitivity.
const axle={
 corolla:[2.70,.61,1.66,1.01,.07,.98],
 q3:[2.56,.57,1.92,1.044,.43,.963],
 jetour:[2.74,.58,1.93,1.02,.09,.96],
 m4:[2.86,.527,1.50,1.17,1,1.11],
 g20:[2.85,.51,1.66,1.09,.84,1.01],
 su7:[2.99,.49,1.89,1.16,.53,.91],
 univ:[2.75,.601,1.68,1.04,.02,.96],
 tank:[2.75,.536,2.31,.92,.46,.78],
 haval:[2.80,.55,2.17,.94,.42,.82],
 a06:[2.92,.52,1.98,1.07,.36,.85]
}
export function lateral(g,dt,hand,brake,align){
 const [base,frontWeight,inertia,mu,drive,sensitivity]=axle[g.car]
 const a=base*(1-frontWeight),b=base*frontWeight
 const speed=g.v,travel=max(8,speed)
 const steer=g.steer
 const contact=1-sat(g.air+g.hop*6)
 const velocity=smooth((speed-6)/19)*(.88+.12*smooth((speed-19)/19))
 const handTarget=hand?smooth((speed-5)/9):0
 g.handPressure+=(handTarget-g.handPressure)*(1-exp(-dt*(hand?5.45:5.9)))
 // Rear grip relaxes over distance as the tyre carcass unwinds. Only
 // sustained cornering can spend the traction remaining after drive.
 const demand=abs(steer)*velocity
 const combined=smooth((demand-.54)/.49)*(.29+.71*g.throttle)
 const handLoss=(.88+.075*(inertia-1.5))*g.handPressure
 const powerLoss=combined*(.29+.18*drive)
 const loadTransfer=.085*max(0,-g.load)*demand
 const overrun=smooth((abs(g.slip)-.045)/.26)
 const residual=overrun*drive*g.throttle*(.024+.068*demand)
 const loss=sat(max(handLoss,powerLoss)+loadTransfer+residual)
 const response=loss>g.breakaway?5.3:10.4-5*drive*g.throttle
 g.breakaway+=(loss-g.breakaway)*(1-exp(-response*dt*contact))
 const pressure=smooth((abs(steer)-.14)/.8)
 const responseLock=(.031+(.182+.053*(inertia-1.5))*g.handPressure+.058*pressure)*sensitivity
 const counter=steer*g.slip<0
 const delta=steer*(responseLock+(counter?.19*overrun:0))*velocity*(1-align)
 const grip=mu*9.81*(g.gravel?.73:1)
 const rearGrip=max(.10,1-g.breakaway)
 const frontGrip=1-.16*combined*(1-drive)
 // Impulse left over from the previous step's off-centre impact.
 if(g.spinVel){g.slipRate+=g.spinVel;g.spinVel=0}
 const omega=g.slipRate,slip=g.slip
 const front=grip*frontWeight*frontGrip*tanh((sin(slip+delta)-omega*a/travel)*9.1)
 const back=grip*(1-frontWeight)*rearGrip*tanh((sin(slip)+omega*b/travel)*11.4)
 const moment=(a*front*cos(delta)-b*back)/inertia
 const stability=1.98+(1-drive)*1.19+7.13*rearGrip*rearGrip+brake*4.5+align*10+9*(1-velocity)
 const damping=1.05+1.57*rearGrip+.53*(1-drive)+brake*1.7+align*4+3*(1-velocity)
 // A slide can reverse or unwind even beyond 90 degrees. No elapsed-time
 // trigger, chosen turn direction or prescribed rotation endpoint.
 const resistance=stability*sin(slip)
 const catchTorque=counter?steer*overrun*(2.7+1.6*velocity):0
 const sideways=smooth((abs(slip)-.74)/1.08)*velocity
 const yawAccel=contact*(moment-resistance+catchTorque)-omega*(.12+damping*(1-.41*sideways)*contact)
 g.slipRate+=yawAccel*dt
 g.slip=wrap(slip+g.slipRate*dt)
 g.spinout=Number(abs(g.slip)>(g.spinout?.73:1.19))
 g.slide=sat((abs(g.slip)-.034)/.54)*smooth(speed/7)
 g.lateralAccel=(front+back)*cos(slip)*contact
}
export function impactYaw(g,side,force){
 // A glancing contact at a parallel sill has less leverage than a hit
 // at a front corner. The sign switches when the tail hits first.
 const [,weight,inertia]=axle[g.car]
 const toward=sin(g.yaw)*side
 const lever=(.43+1.02*tanh(3.2*toward))*(1.52-weight)
 const normalSpeed=force*(.10+.014*min(14,force))
 g.spinVel-=side*min(5.9,normalSpeed)*lever/inertia
}
