(()=>{
const T=window.THREE
let renderer
try{renderer=new T.WebGLRenderer({alpha:true,antialias:true})}catch{return}
const scene=new T.Scene(), cache=new Map(), mats=new Map(),geo=new Map()
scene.add(new T.HemisphereLight(0xfff8ea,0xffd0b6,1.7))
const sun=new T.DirectionalLight(0xfff2dc,2.1)
sun.position.set(-4,7,3);scene.add(sun)
let root
function mesh(g,c,x,y,z,w,h,d){
 if(!mats.has(c))mats.set(c,new T.MeshStandardMaterial({color:c,roughness:.72}))
 const m=new T.Mesh(g,mats.get(c))
 m.position.set(x,y,z);m.scale.set(w,h,d);root.add(m);return m
}
function geometry(k,create){if(!geo.has(k))geo.set(k,create());return geo.get(k)}
const ball=(...args)=>mesh(geometry('ball',()=>new T.SphereGeometry(1,24,14)),...args)
const disk=(c,x,y,z,r,h)=>mesh(geometry('disc',()=>new T.CylinderGeometry(1,1,1,40)),c,x,y,z,r,h,r)
const box=(...args)=>mesh(geometry('box',()=>new T.BoxGeometry()),...args)
const ring=(c,x,y,z,r)=>{const a=mesh(geometry('ring',()=>new T.TorusGeometry(1,.125,8,32)),c,x,y,z,r,r,r);a.rotation.x=Math.PI/2}
function ingredient(item,y,icon,cap){
 const n=item.ingredient||item,qty=item.part||1,total=item.total||1
 const g=group(n),c=color(n)
 if(n==='Тортилья'){
 disk('#f4cb84',0,y,0,1.38,.06)
 for(let i=0;i<30;i++)ball('#c79555',Math.cos(i*4)*i*.04,y+.03,Math.sin(i*4)*i*.04,.045,.009,.035)
 return .055
 }
 if(g===0){
 const h=cap?.53:.23
 ball('#dc7920',0,y+.11,0,1.2,.19,1.2)
 ball('#f6a63e',0,y+.19,0,1.19,h,1.19)
 if(cap)for(let i=0;i<34;i++){
 const r=Math.sqrt(i/34)*1.04,a=i*2.4
 ball(/Чеддер/.test(n)?'#ffcd39':'#fff0bf',r*Math.cos(a),y+.19+h*Math.sqrt(1-r*r/1.42),r*Math.sin(a),.083,.022,.035).rotation.y=a
 }
 else ball('#ffe4ac',0,y+.31,0,1.13,.14,1.13)
 return .41
 }
 if(n==='Картофель фри'||n==='Грибы жареные'){
 const fries=n==='Картофель фри'
 for(let i=0;i<(fries?26:9);i++){
 const x=.88*Math.sin(i*2.35),z=.59*Math.cos(i*1.35)
 if(fries)box('#ffbf36',x,y+.09+i*.017,z,.13,.14,1.22).rotation.y=i*.4
 else ball('#ab754e',x,y+.12,z,.31,.16,.29)
 }
 return fries?.52:.26
 }
 if(/Стрипсы|Креветки|Наггетсы|пополам/.test(n)){
 const count=/пополам/.test(n)?2:icon?3:qty
 for(let i=0;i<count;i++){
 const a=i*6.28/count,d=count===1?0:.65
 const x=d*Math.sin(a),z=d*Math.cos(a)
 if(n==='Креветки')ring('#eb8054',x,y+.12,z,.37)
 else ball('#e19432',x,y+.17,z,.42,.23,/Стрипсы|пополам/.test(n)?.78:.48).rotation.y=a
 }
 return .39
 }
 if(g===1){
 if(n==='Наггетсы'){for(let i=-1;i<(icon?3:qty)-1;i++)ball('#dd8123',i*.66,y+.2,i===0?.36:-.22,.48,.28,.59).rotation.y=i;return .46}
 ball(/Куриная|Рыбная/.test(n)?'#df8b35':'#6d311e',0,y+.14,0,1.2,.24,1.2)
 for(let i=-2;i<=2;i++)ball('#462119',i*.35,y+.354-.011*i*i,0,.052,.021,.62-.07*i*i).rotation.y=.32
 return .36
 }
 if(g===2){
 if(icon){
 disk(c,0,.55,0,.55,1.1);ball(c,0,1,0,.55,.31,.55)
 disk('#394741',0,1.31,0,.36,.19)
 mesh(geometry('nose',()=>new T.CylinderGeometry(.065,.19,.53,18)),c,0,1.63,0,1,1,1)
 disk('#fff7e2',0,.57,0,.56,.52);ball(c,0,.58,.55,.18,.18,.04)
 }else for(let i=0;i<70*qty/total;i++){const a=i*.24,r=i/72;ball(c,r*Math.cos(a),y+.06,r*Math.sin(a),.14,.085,.14)}
 return .14
 }
 if(g===3){for(let i=0;i<(icon?3:qty);i++)box(c,0,y+.068+i*.12,0,1.96,.135,1.96).rotation.y=.18+i*.22;return .14*qty}
 if(/хруст/.test(n)){for(let i=0;i<32*qty/total;i++)box('#ca6e18',Math.cos(i)*Math.sqrt(i/32),y+.1+i%3*.045,Math.sin(i)*Math.sqrt(i/32),.34,.13,.14).rotation.y=i;return .22}
 const slices=!icon&&/Томат|Огурцы/.test(n)
 const count=slices?qty:6
 for(let i=0;i<count;i++){
 const a=i*Math.PI*2/count,x=Math.cos(a)*(count===1?0:.62),z=Math.sin(a)*(count===1?0:.62),t=y+.08+i*.022
 if(/свежий/.test(n)){ring('#bd69ae',x,t,z,.49);ring('#fff3ef',x,t,z,.35)}
 else if(/Салат/.test(n)){ball(i%2?'#66ac35':'#97ce45',x,t,z,.72,.15,.57).rotation.set(.23,a,.19);ball('#82bd32',0,t,0,.8,.14,.67)}
 else{disk(c,x,t,z,.49,.13);disk(/Томат/.test(n)?'#ff7452':'#a7d45c',x,t+.071,z,.39,.02)
 for(let j=0;j<5;j++)ball('#ffe497',x+.24*Math.cos(j*1.26),t+.09,z+.24*Math.sin(j*1.26),.056,.014,.032)}
 }
 return .25
}
function render(items,kind){
 const key=kind+JSON.stringify(items)
 if(cache.has(key))return cache.get(key)
 root=new T.Group();scene.add(root)
 const icon=kind==='icon',hero=kind==='hero'
 let y=0
 if(!icon){disk('#b8d6ce',0,-.12,0,1.73,.14);disk('#fff9eb',0,-.05,0,1.68,.09);ring('#f1d8ae',0,-.08,0,1.49)}
 items.forEach((n,i)=>y+=ingredient(n,y,icon,icon||(hero&&i===items.length-1)))
 if(kind==='roll')for(const dir of [-1,1])box('#edbc72',dir*.59,y+.15,0,1.55,.14,2.25).rotation.set(0,dir*.14,-dir*.26)
 const camera=new T.OrthographicCamera(-1,1,1,-1,.1,80)
 camera.position.set(1,icon?6:hero?3.5:7,10);camera.lookAt(0,0,0);camera.updateMatrixWorld()
 const bounds=new T.Box3()
 root.updateMatrixWorld(true)
 for(const m of root.children){
 const v=m.geometry.attributes.position
 const matrix=new T.Matrix4().multiplyMatrices(camera.matrixWorldInverse,m.matrixWorld)
 const p=new T.Vector3()
 for(let i=0;i<v.count;i+=2)bounds.expandByPoint(p.fromBufferAttribute(v,i).applyMatrix4(matrix))
 }
 const size=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3())
 const w=size.x*.54,h=size.y*.54
 Object.assign(camera,{left:center.x-w,right:center.x+w,top:center.y+h,bottom:center.y-h})
 camera.updateProjectionMatrix()
 renderer.setSize(icon?140:360,Math.round((icon?140:360)*h/w))
 renderer.render(scene,camera)
 const url=renderer.domElement.toDataURL()
 scene.remove(root)
 if(cache.size>120)cache.clear()
 cache.set(key,url);return url
}
const original=draw
draw=function(){
 original()
 const r=recipe()
 const img=(items,kind)=>'<img alt="" class="model" src="'+render(items,kind)+'">'
 const hero=document.querySelector('.hero')
 if(hero){hero.innerHTML=img(['Булочка','Котлета Ангус','Сыр Чеддер','Салат Айсберг','Томат','Булочка'],'hero');return}
 if(!r)return
 const items=s.built||[]
 const half=pos=>items.filter(i=>i.side===pos).reduce((a,i)=>{if(i.part>1)a.pop();a.push(i);return a},[])
 if(s.phase==='done'){
 const result=document.querySelector('article .stack,article .wrap')
 if(result)result.outerHTML=img(r.base?[r.base,...half('top'),...half('bottom')]:[...half('bottom'),...half('top').reverse()],r.base?'roll':'hero')
 }
 document.querySelectorAll('[data-item]').forEach(b=>b.querySelector('svg').outerHTML=img([names[b.dataset.item]],'icon'))
 document.querySelectorAll('.half').forEach(b=>{
 const pos=b.dataset.side
 b.querySelector('.stack').innerHTML=img([...(r.base&&items.length?[r.base]:[]),...half(pos)],pos)
 })
}
draw()
})()
