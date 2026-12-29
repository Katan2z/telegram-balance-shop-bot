function quickStart(t, now=new Date()){
  const d=new Date(now)
  if(!Number.isFinite(t.hours)||t.hours<0.01||t.hours>87600||!Number.isFinite(t.hold)||t.hold<0||t.hold>=t.hours||
    !t.product?.trim()||!['custom','defrost','prep','production'].includes(t.kind)||
    (t.kind==='custom'?t.catalog!=='':!t.catalog?.trim())||![0,1].includes(t.days)||
    !Number.isInteger(t.offset)||t.offset<0||t.offset>99999) throw Error('Проверьте название, привязку и сроки продукта.')
  if(t.start==='fixed' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t.time)){
    const [h,m]=t.time.split(':').map(Number)
    d.setDate(d.getDate()+t.days)
    d.setHours(h,m,0,0)
    if(d.getHours()!==h||d.getMinutes()!==m)throw Error('Это время не существует в вашем часовом поясе.')
  }else if(t.start==='offset'&&t.offset>0)d.setTime(+d+t.offset*60000)
  else if(t.start!=='now')throw Error('Проверьте режим и время старта.')
  return d
}
function quickValidate(tile){
  const keys=new Set()
  const valid=x=>x.active!=null&&Number.isInteger(x.position)&&x.position>=0
  if(!tile.title?.trim()||!valid(tile)||!Array.isArray(tile.products))throw Error('Проверьте название и порядок плашки.')
  for(const p of tile.products){
    if(!valid(p)||!p.label?.trim()||!/^[-_a-zA-Z0-9]{1,64}$/.test(p.key)||keys.has(p.key)||p.key==='all'||
        !Array.isArray(p.timers)||![1,2].includes(p.timers.length))throw Error('Проверьте названия, уникальные ID и порядок продуктов.')
    keys.add(p.key)
    p.timers.forEach(t=>quickStart(t))
  }
  if(tile.active&&!tile.products.some(p=>p.active&&p.include_all))throw Error('Добавьте активный продукт в комплект.')
}
