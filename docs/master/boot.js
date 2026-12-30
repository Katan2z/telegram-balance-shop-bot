async function script(src) {
  return new Promise((resolve,reject)=>{
    const node=document.createElement('script')
    node.onload=resolve
    node.onerror=reject
    node.src=src
    document.head.appendChild(node)
  })
}
(async()=>{
  const status=document.getElementById('warning')
  status.textContent='Готовим кухню…'
  try{
    const response=await fetch('recipes.json?v=2',{signal:AbortSignal.timeout(12000)})
    if(!response.ok)throw Error()
    document.getElementById('recipes').textContent=JSON.stringify(await response.json())
    status.textContent=''
    await script('game.js?v=3')
  }catch{
    status.textContent='Не удалось загрузить игру. '
    const retry=document.createElement('button')
    retry.textContent='Повторить'
    retry.onclick=()=>location.reload()
    status.appendChild(retry)
    return
  }
  try{await script('three.min.js');await script('kitchen3d.js?v=3')}catch{/* Keep the playable 2D view. */}
})()
