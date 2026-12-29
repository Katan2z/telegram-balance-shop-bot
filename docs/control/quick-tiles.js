(() => {
  navItems.splice(-1,0,['quick-tiles','▦','Быстрые плашки','super'])
  const previous=window.openPage
  window.openPage=function(page){
    if(page!=='quick-tiles')return previous(page)
    if(currentProfile.admin_role!=='super_admin')return
    nav.querySelectorAll('button').forEach(b=>b.classList.toggle('active',b.dataset.page===page))
    document.querySelector('#crumb').textContent='Быстрые плашки'
    content.innerHTML='<div class="qt"></div>'
    mount(content.firstChild)
  }
  const uid=()=>crypto.randomUUID()
  const timer=()=>({product:'',hours:1,hold:0,start:'now',time:'09:00',offset:0,days:0,catalog:'',kind:'custom'})
  const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
  const order=(a,b)=>a.position-b.position
  async function mount(root){
    root.innerHTML=`<style>
      .qt .panel{margin:12px 0;padding:18px}
      .qt .rowQ{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
      .qt .rowQ>b{margin-right:auto}
      .qt .fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(185px,100%),1fr));gap:12px;margin:12px 0}
      .qt label{display:grid;gap:5px;font-size:13px;font-weight:650}
      .qt input,.qt select{max-width:100%;min-width:0;padding:10px;border:1px solid #dfc7ab;border-radius:10px;background:white}
      .qt input[type=checkbox]{width:21px;height:21px;accent-color:#753821}
      .qt summary{font-weight:800;cursor:pointer;padding:9px}
      .qt .sample{background:#ffefc2;padding:14px;border:1px solid #eca92c;border-radius:14px;display:inline-grid}
      .qt [role=alert]{color:#a72410;white-space:pre-wrap;overflow-wrap:anywhere}
      .qt .barQ{position:sticky;bottom:0;background:#fff9ed;padding:12px;z-index:3}
    </style><h1>Быстрые плашки</h1><p>Общие для всех ресторанов · изменения видны после сохранения</p><div id="qtBody">Загрузка…</div><div role="alert"></div>`
    const body=root.querySelector('#qtBody'),error=root.querySelector('[role=alert]')
    const api=window.bk8Api
    let tiles=[],edit=null,fields=[],busy=false
    const btn=(action,text)=>'<button class="secondary" data-q="'+action+'">'+text+'</button>'
    function field(obj,key,name,type='text'){
      const i=fields.push([obj,key])-1
      const input=typeof type==='object' ? '<select data-f="'+i+'">'+Object.entries(type).map(([v,n])=>'<option value="'+v+'" '+(String(obj[key])===v?'selected':'')+'>'+n+'</option>').join('')+'</select>':
      '<input data-f="'+i+'" type="'+type+'" '+(type==='checkbox'&&obj[key]?'checked':'')+' value="'+esc(obj[key])+'">'
      return '<label>'+name+input+'</label>'
    }
    const num=(o,k,n)=>field(o,k,n,'number')
    const common=o=>num(o,'position','Порядок')+field(o,'active','Включено','checkbox')
    function timing(t){
      return '<div class="fields">'+field(t,'product','Название на этикетке')+num(t,'hours','Срок, ч')+num(t,'hold','Выдержка, ч (0 — нет)')+
        field(t,'start','Старт',{now:'При печати',fixed:'По расписанию',offset:'Через интервал'})+
        (t.start==='fixed'?field(t,'days','День',{0:'Сегодня',1:'Завтра'})+field(t,'time','Время','time'):t.start==='offset'?num(t,'offset','Через сколько минут'):'')+
        field(t,'kind','Сверять по каталогу',{custom:'Без привязки',defrost:'Разморозка',prep:'Подготовка',production:'Производство'})+
        (t.kind==='custom'?'':field(t,'catalog','Название в каталоге (варианты через |)'))+'</div>'
    }
    function preview(){
      const box=body.querySelector('#qtPreview')
      try{
        quickValidate(edit)
        box.innerHTML='<div class="sample"><small>'+esc(edit.description)+'</small><b>'+esc(edit.title)+'</b></div>'+
          edit.products.filter(p=>p.active).sort(order).map(p=>p.timers.map(t=>{
            const start=quickStart(t)
            return '<p>'+esc(p.label)+' → <b>'+esc(t.product)+'</b> · '+t.hours+' ч · '+start.toLocaleString('ru-RU')+' → '+new Date(+start+t.hours*3600000).toLocaleString('ru-RU')+'</p>'
          }).join('')).join('')
      }catch(e){box.textContent=e.message}
    }
    function render(open=-1){
      fields=[]
      error.textContent=''
      if(!edit){
        body.innerHTML=btn('new','＋ Новая плашка')+tiles.map((t,i)=>'<div class="panel rowQ"><b>'+t.position+' · '+esc(t.title)+' ('+t.products.length+')</b>'+
          btn('edit:'+i,'Изменить')+btn('toggle:'+i,t.active?'Отключить':'Включить')+btn('copy:'+i,'Дублировать')+btn('delete:'+i,'Удалить')+'</div>').join('')
        return
      }
      body.innerHTML='<div class="panel fields">'+field(edit,'title','Название')+field(edit,'description','Подпись')+common(edit)+'</div>'+
        edit.products.map((p,i)=>'<details class="panel" '+(open===i?'open':'')+'><summary>'+esc(p.label||'Новый продукт')+' · '+p.timers.length+' тайм.</summary><div class="fields">'+
          field(p,'key','Внутренний ID')+field(p,'label','Название кнопки')+common(p)+field(p,'include_all','В комплекте','checkbox')+field(p,'batch_label','Особая подпись в комплекте')+'</div>'+
          p.timers.map(timing).join('')+btn('pair:'+i,p.timers.length===1?'Добавить второй таймер':'Убрать второй таймер')+btn('remove:'+i,'Удалить продукт')+'</details>').join('')+
        btn('add','＋ Продукт')+'<h2>Предпросмотр</h2><div class="panel" id="qtPreview"></div><div class="rowQ barQ">'+btn('cancel','Отмена')+'<button class="primary compact" data-q="save">Сохранить</button></div>'
      preview()
    }
    async function load(){
      tiles=await api('rpc/quick_list')
      tiles.forEach(t=>t.products.sort(order))
      edit=null
      render()
    }
    async function write(d,removing=false){
      if(!removing)quickValidate(d)
      busy=true
      body.inert=true
      try{
        if(await api('rpc/quick_save',{method:'POST',body:JSON.stringify({d,removing})})!==true)throw Error('Нет подтверждения записи')
        await load()
        toast('Изменения сохранены')
      }finally{busy=false;body.inert=false}
    }
    body.oninput=e=>{
      const a=fields[e.target.dataset.f]
      if(!a)return
      const [o,k]=a,x=e.target
      o[k]=x.type==='checkbox'?x.checked:x.type==='number'?x.valueAsNumber:k==='days'?Number(x.value):x.value
      if(k==='kind'&&o.kind==='custom')o.catalog=''
      if(k==='kind'||k==='start')render(edit.products.findIndex(p=>p.timers.includes(o)))
      else preview()
    }
    body.onclick=async e=>{
      const action=e.target.closest('[data-q]')?.dataset.q
      if(!action||busy)return
      const [a,index]=action.split(':'),i=Number(index),t=tiles[i],p=edit?.products[i]
      try{
        if(a==='delete'){if(confirm('Удалить «'+t.title+'» со всеми продуктами?'))await write(t,true);return}
        if(a==='toggle'){await write({...t,active:!t.active});return}
        if(a==='save'){await write(edit);return}
        if(a==='cancel')edit=null
        if(a==='new')edit={id:uid(),title:'',description:'',active:true,position:tiles.length,products:[]}
        if(a==='edit'||a==='copy')edit=structuredClone(t)
        if(a==='copy')Object.assign(edit,{id:uid(),updated_at:null,title:t.title+' · копия',active:false})
        if(a==='add'){
          edit.products.push({key:uid(),rule:'',label:'',active:true,include_all:true,batch_label:'',position:edit.products.length,timers:[timer()]})
          render(edit.products.length-1)
          body.querySelector('details[open]').scrollIntoView()
          return
        }
        if(a==='remove'&&confirm('Убрать продукт?'))edit.products.splice(i,1)
        if(a==='pair')p.timers.length===1?p.timers.push(timer()):p.timers.pop()
        render(i)
      }catch(err){error.textContent=err.message;error.scrollIntoView()}
    }
    try{
      if((await window.bk8AccessSession()).profile.admin_role!=='super_admin')throw Error('Нет доступа')
      await load()
    }catch(e){body.textContent='Раздел недоступен';error.textContent=e.message}
  }
})()
