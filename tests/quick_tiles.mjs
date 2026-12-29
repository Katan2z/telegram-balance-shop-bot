import fs from 'node:fs'
import assert from 'node:assert/strict'
const {PGlite}=await import(process.env.PGLITE_CI?'../.audit-runtime/node_modules/@electric-sql/pglite/dist/index.js':'../.audit-runtime/package/dist/index.js')
const db=new PGlite()
const uid='00000000-0000-4000-8000-000000000001'
await db.exec(`create role anon;create role authenticated;create schema auth;
create table auth.users(id uuid primary key,raw_app_meta_data jsonb);
insert into auth.users values('${uid}','{"admin_role":"super_admin"}');
create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
create function auth.jwt() returns jsonb language sql as $$select jsonb_build_object('app_metadata',jsonb_build_object('admin_role',current_setting('test.role')))$$;
set test.uid='${uid}';set test.role='super_admin';`)
await db.exec(fs.readFileSync('docs/migrations/20261229_quick_tiles.sql','utf8'))
const get=async()=> (await db.query("select * from quick_tiles order by position")).rows
const save=(d,remove=false)=>db.query('select quick_save($1,$2)',[JSON.stringify(d),remove])
const p=(await db.query("select * from quick_products where tile_id='dip'")).rows
assert.equal(p.length,8)
const d={...(await get())[0],id:'copy',updated_at:null,products:p,active:false}
await db.exec('set role authenticated')
await save(d)
assert.equal((await get()).length,5)
await assert.rejects(save(d))
d.updated_at=(await get()).find(t=>t.id==='copy').updated_at
await save({...d,title:'Test'})
d.updated_at=(await db.query("select updated_at::text from quick_tiles where id='copy'")).rows[0].updated_at
await assert.rejects(save({...d,products:[{...p[0],timers:[{...p[0].timers[0],hours:0}]}]}))
for(const role of ['restaurant_admin','user','super_admin']){
 await db.exec("set test.role='"+role+"'")
 if(role==='super_admin')await db.exec("set test.uid='00000000-0000-4000-8000-000000000002'")
 assert.equal((await get()).length,4)
 await assert.rejects(save(d,true))
 assert.equal((await db.query('delete from quick_products returning *')).rows.length,0)
 await assert.rejects(db.exec("insert into quick_tiles select 'bad',title,description,position,true,now(),now() from quick_tiles limit 1"))
}
await db.exec('set role anon')
assert.equal((await get()).length,4)
assert.equal((await db.query("select * from quick_products where tile_id='copy'")).rows.length,0)
await assert.rejects(save(d))
const visible=(await db.query('select quick_list() as data')).rows[0].data
assert.equal(visible.length,4)
assert.equal(visible[3].products.length,8)
await assert.rejects(db.exec('delete from quick_tiles'))
await db.exec("set role authenticated;set test.uid='"+uid+"'")
await save(d,true)
assert.equal((await get()).length,4)
console.log('quick tiles RLS and CRUD passed')
