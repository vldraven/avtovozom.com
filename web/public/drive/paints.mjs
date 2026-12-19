// Production colour names by model and generation, with approximate sRGB
// samples for the daylight shader. Markets and sources are in README.md.
export const paints={
 g20:[
  ['Mineral Grey','#616a73','metal','B39'],['Portimao Blue','#2359af','metal','C31'],
  ['Alpine White','#f3f4ef','solid','300'],['Melbourne Red','#b52832','metal','A75'],
  ['Black Sapphire','#12171f','black','475'],['Sunset Orange','#cb502a','metal','C1X'],
  ['Mineral White','#e3e1d8','pearl','A96']
 ],
 m4:[
  ['M Isle of Man Green','#006e59','metal','C4G'],['M São Paulo Yellow','#dadf30','solid','C4H'],
  ['M Brooklyn Grey','#a3a9af','metal','C4P'],['M Toronto Red','#d33428','metal','C3G'],
  ['M Portimao Blue','#2359af','metal','C31'],['Alpine White','#f3f4ef','solid','300'],
  ['Black Sapphire','#12171f','black','475']
 ],
 su7:[
  ['Aqua Blue','#66c7d0','metal'],['Verdant Green','#195948','metal'],
  ['Mineral Gray','#8c9398','metal'],['Basalt Grey','#424449','metal'],
  ['Meteor Blue','#b5d0ec','pearl'],['Diamond Black','#121419','black'],
  ['Pearl White','#efece6','pearl'],['Lava Orange','#f35624','metal'],
  ['Radiant Purple','#9780c8','pearl']
 ],
 tank:[
  ['Чарский оранжевый','#e25a24','metal'],['Белый Ольхон','#edece5','pearl'],
  ['Чёрный Богдо','#101315','black'],['Серый Шантар','#697076','metal'],
  ['Красный Эльтон','#a82227','metal']
 ],
 haval:[
  ['Серый','#727b7d','metal'],['Оранжевый','#ce6b32','metal'],['Белый','#eeeee7','pearl'],
  ['Чёрный','#15171c','black'],['Коричневый','#735b4f','metal']
 ],
 univ:[
  ['Атомный серый','#a0abb2','metal'],['Перламутровый белый','#eaeae3','pearl'],
  ['Глубокий чёрный','#101317','black'],['Звёздный серый','#4e575d','metal'],
  ['Искрящийся красный','#b72436','metal']
 ],
 jetour:[
  ['Ванильный голубой','#a4c6cd','solid'],['Призрачный серый','#696d76','metal'],
  ['Галактический чёрный','#101519','black'],['Лунный белый','#ecefea','pearl'],
  ['Шёлковый красный','#b01a36','metal']
 ],
 corolla:[
  ['Celestite','#8299ac','metal','1K3'],['Super White','#f3f4f0','solid','040'],
  ['Barcelona Red Metallic','#af2436','metal','3R3'],['Blue Crush Metallic','#224499','metal','8W7'],
  ['Black Sand Pearl','#14161c','black','209'],['Classic Silver Metallic','#b4b8bb','metal','1F7'],
  ['Blue Print','#193354','metal','8X8'],['Blizzard Pearl','#e6e4dc','pearl','070']
 ],
 q3:[
  ['Hainan Blue','#247aa3','metal'],['Glacier White','#eaeef0','metal'],
  ['Mythos Black','#141619','black'],['Monsoon Gray','#64696e','metal'],
  ['Misano Red','#bf1c30','pearl'],['Florett Silver','#b6b9bc','metal']
 ]
}
export function paintByName(id,name){
 return paints[id].find(row=>row[0]===name)||paints[id][0]
}
