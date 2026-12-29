begin;
create table public.quick_owner(singleton boolean primary key check(singleton), owner_id uuid not null references auth.users(id));
alter table public.quick_owner enable row level security;
revoke all on public.quick_owner from public,anon,authenticated;
insert into public.quick_owner values(true,(select id from auth.users where raw_app_meta_data->>'admin_role'='super_admin'));
create function public.quick_admin() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.quick_owner o join auth.users u on u.id=o.owner_id
 where o.owner_id=auth.uid() and u.raw_app_meta_data->>'admin_role'='super_admin'
 and auth.jwt()->'app_metadata'->>'admin_role'='super_admin')
$$;
create function public.quick_valid(a jsonb) returns boolean language plpgsql immutable as $$
declare t jsonb;
begin
 if jsonb_typeof(a)<>'array' or jsonb_array_length(a) not between 1 and 2 then return false; end if;
 for t in select value from jsonb_array_elements(a) loop
 if (jsonb_typeof(t->'product')='string' and length(trim(t->>'product')) between 1 and 80
 and jsonb_typeof(t->'hours')='number' and (t->>'hours')::numeric between 0.01 and 87600
 and jsonb_typeof(t->'hold')='number' and (t->>'hold')::numeric>=0 and (t->>'hold')::numeric<(t->>'hours')::numeric
 and t->>'start' in ('now','fixed','offset')
 and jsonb_typeof(t->'days')='number' and t->>'days' ~ '^[01]$'
 and jsonb_typeof(t->'offset')='number' and t->>'offset' ~ '^[0-9]{1,5}$'
 and (t->>'start'<>'fixed' or t->>'time' ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
 and (t->>'start'<>'offset' or (t->>'offset')::int>0)
 and jsonb_typeof(t->'catalog')='string' and ((t->>'kind'='custom' and t->>'catalog'='') or
 (t->>'kind' in ('prep','production','defrost') and trim(t->>'catalog')<>''))) is not true then return false; end if;
 end loop;
 return true;
end $$;
create table public.quick_tiles(
 id text primary key check(id ~ '^[a-zA-Z0-9_-]{1,64}$'),
 title text not null check(length(trim(title)) between 1 and 80),
 description text not null check(length(description)<=150),
 position int not null check(position>=0), active boolean not null,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now());
create table public.quick_products(
 tile_id text references public.quick_tiles on delete cascade,
 key text check(key ~ '^[a-zA-Z0-9_-]{1,64}$' and key<>'all'),
 primary key(tile_id,key),label text not null check(length(trim(label)) between 1 and 80),
 position int not null check(position>=0),active boolean not null,
 rule text not null,include_all boolean not null,batch_label text not null check(length(batch_label)<=80),
 timers jsonb not null check(public.quick_valid(timers)),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now());
create function public.quick_touch() returns trigger language plpgsql as $$
begin new.created_at=old.created_at;new.updated_at=clock_timestamp();return new;end $$;
do $$declare t text;begin
 foreach t in array array['quick_tiles','quick_products'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 execute format('grant select on public.%I to anon,authenticated',t);
 execute format('grant insert,update,delete on public.%I to authenticated',t);
 execute format('create policy owner_write on public.%I for all to authenticated using(public.quick_admin()) with check(public.quick_admin())',t);
 execute format('create trigger touch before update on public.%I for each row execute function public.quick_touch()',t);
 end loop;
end $$;
create policy visible on public.quick_tiles for select to anon,authenticated using(active);
create policy visible on public.quick_products for select to anon,authenticated using(active and exists(select from public.quick_tiles where id=tile_id and active));

create function public.quick_save(d jsonb, removing boolean default false) returns boolean language plpgsql security invoker set search_path=public,pg_temp as $$
declare k text:=d->>'id'; stamp timestamptz;
begin
 if not public.quick_admin() then raise exception 'Нет доступа'; end if;
 select updated_at into stamp from public.quick_tiles where id=k for update;
 if stamp is distinct from (d->>'updated_at')::timestamptz then raise exception 'Данные изменились. Обновите список';end if;
 if removing then delete from public.quick_tiles where id=k;return found;end if;
 if stamp is null then
 insert into public.quick_tiles(id,title,description,position,active) values(k,d->>'title',d->>'description',(d->>'position')::int,(d->>'active')::boolean);
 else
 update public.quick_tiles set title=d->>'title',description=d->>'description',position=(d->>'position')::int,active=(d->>'active')::boolean where id=k;
 end if;
 if jsonb_typeof(d->'products') is distinct from 'array' then raise exception 'Нет списка продуктов';end if;
 delete from public.quick_products where tile_id=k and key not in(select p->>'key' from jsonb_array_elements(d->'products') p);
 insert into public.quick_products(tile_id,key,label,position,active,rule,include_all,batch_label,timers)
 select k,key,label,position,active,rule,include_all,batch_label,timers from jsonb_populate_recordset(null::public.quick_products,d->'products')
 on conflict(tile_id,key) do update set label=excluded.label,position=excluded.position,active=excluded.active,
 rule=excluded.rule,include_all=excluded.include_all,batch_label=excluded.batch_label,timers=excluded.timers;
 if (d->>'active')::boolean and not exists(select from public.quick_products where tile_id=k and active and include_all) then raise exception 'Добавьте активный продукт в комплект';end if;
 return true;
end $$;
revoke all on function public.quick_save(jsonb,boolean) from public,anon;
grant execute on function public.quick_save(jsonb,boolean) to authenticated;
-- Initial snapshot from 438f67a. Seed as migration owner only.
do $$declare d jsonb;begin
 for d in select value from jsonb_array_elements($seed$[{"id":"defrost","title":"Быстрая печать разморозки","description":"Сегодня · 20:00","position":0,"active":true,"products":[{"key":"tortilla","label":"Тортилья 9″","position":0,"active":true,"include_all":true,"batch_label":"","rule":"tortilla","timers":[{"product":"Тортилья 9\"","hours":96,"hold":0,"start":"fixed","time":"20:00","days":0,"offset":0,"catalog":"Тортилья 9\"","kind":"defrost"}]},{"key":"crispy-defrost","label":"Хрустящий лук (Корона Фуд)","position":1,"active":true,"include_all":true,"batch_label":"","rule":"crispy-defrost","timers":[{"product":"Хрустящий лук (Корона Фуд)","hours":72,"hold":0,"start":"fixed","time":"20:00","days":0,"offset":0,"catalog":"Хрустящий лук (Корона Фуд)","kind":"defrost"}]},{"key":"buns","label":"Булочки в ассортименте","position":2,"active":true,"include_all":true,"batch_label":"","rule":"buns","timers":[{"product":"Булочки в ассортименте","hours":54,"hold":0,"start":"fixed","time":"20:00","days":0,"offset":0,"catalog":"Булочки в ассортименте","kind":"defrost"}]}]},{"id":"closing","title":"Таймеры на закрытие","description":"На завтра","position":1,"active":true,"products":[{"key":"jalapeno-brine","label":"Халапеньо с рассолом","position":0,"active":true,"include_all":true,"batch_label":"","rule":"jalapeno-brine","timers":[{"product":"Халапеньо с рассолом","hours":12,"hold":1,"start":"fixed","time":"08:00","days":1,"offset":0,"catalog":"Халапеньо|Халапеньо (Oliveto)","kind":"production"}]},{"key":"jalapeno-dry","label":"Халапеньо без рассола","position":1,"active":true,"include_all":true,"batch_label":"","rule":"jalapeno-dry","timers":[{"product":"Халапеньо без рассола","hours":2,"hold":1,"start":"fixed","time":"08:00","days":1,"offset":0,"catalog":"Халапеньо|Халапеньо (Oliveto)","kind":"production"}]},{"key":"tomato","label":"Томаты","position":2,"active":true,"include_all":true,"batch_label":"","rule":"tomato","timers":[{"product":"Томаты мытые (дез.)","hours":12,"hold":0,"start":"fixed","time":"09:00","days":1,"offset":0,"catalog":"Помидоры (мытые дез.)","kind":"prep"},{"product":"Томаты нарезанные","hours":3,"hold":0,"start":"fixed","time":"10:00","days":1,"offset":0,"catalog":"Помидоры нарезанные","kind":"production"}]},{"key":"salad","label":"Салат Айсберг","position":3,"active":true,"include_all":true,"batch_label":"","rule":"salad","timers":[{"product":"Салат Айсберг","hours":12,"hold":0,"start":"fixed","time":"08:00","days":1,"offset":0,"catalog":"Салат Айсберг","kind":"prep"},{"product":"Салат Айсберг","hours":3,"hold":1,"start":"fixed","time":"08:00","days":1,"offset":0,"catalog":"Салат Айсберг","kind":"production"}]},{"key":"onion","label":"Лук нарезанный","position":4,"active":true,"include_all":true,"batch_label":"","rule":"onion","timers":[{"product":"Лук нарезанный","hours":16,"hold":0,"start":"fixed","time":"08:00","days":1,"offset":0,"catalog":"Лук нарезанный полукольцами|Лук нарезанный","kind":"prep"},{"product":"Лук нарезанный","hours":3,"hold":1,"start":"fixed","time":"08:00","days":1,"offset":0,"catalog":"Лук нарезанный полукольцами|Лук нарезанный","kind":"production"}]},{"key":"crispy","label":"Хрустящий лук","position":5,"active":true,"include_all":true,"batch_label":"","rule":"crispy","timers":[{"product":"Хрустящий лук","hours":8,"hold":0,"start":"fixed","time":"10:00","days":1,"offset":0,"catalog":"Хрустящий лук|Хрустящий лук (Корона Фуд)","kind":"production"}]},{"key":"cheddar","label":"Сыр Чеддер","position":6,"active":true,"include_all":true,"batch_label":"Сыр","rule":"cheddar","timers":[{"product":"Сыр Чеддер","hours":12,"hold":0,"start":"fixed","time":"10:00","days":1,"offset":0,"catalog":"Сыр ломтики Хохланд/Чеддер|Сыр ломтики Чеддер","kind":"prep"},{"product":"Сыр Чеддер","hours":2,"hold":0,"start":"fixed","time":"10:00","days":1,"offset":0,"catalog":"Сыр ломтики Хохланд/Чеддер|Сыр ломтики Чеддер","kind":"production"}]},{"key":"hohland","label":"Сыр Хохланд","position":7,"active":true,"include_all":false,"batch_label":"","rule":"hohland","timers":[{"product":"Сыр Хохланд","hours":12,"hold":0,"start":"fixed","time":"10:00","days":1,"offset":0,"catalog":"Сыр ломтики Хохланд/Чеддер|Сыр ломтики Хохланд","kind":"prep"},{"product":"Сыр Хохланд","hours":2,"hold":0,"start":"fixed","time":"10:00","days":1,"offset":0,"catalog":"Сыр ломтики Хохланд/Чеддер|Сыр ломтики Хохланд","kind":"production"}]},{"key":"parmesan","label":"Сыр Пармезан","position":8,"active":true,"include_all":true,"batch_label":"","rule":"parmesan","timers":[{"product":"Сыр Пармезан","hours":12,"hold":0,"start":"fixed","time":"10:00","days":1,"offset":0,"catalog":"Сыр Пармезан","kind":"prep"},{"product":"Сыр Пармезан","hours":4,"hold":0,"start":"fixed","time":"10:00","days":1,"offset":0,"catalog":"Сыр Пармезан","kind":"production"}]},{"key":"cucumber","label":"Огурцы маринованные","position":9,"active":true,"include_all":true,"batch_label":"","rule":"cucumber","timers":[{"product":"Огурцы с рассолом","hours":24,"hold":0,"start":"fixed","time":"09:00","days":1,"offset":0,"catalog":"Огурцы маринованные","kind":"prep"},{"product":"Огурцы без рассола","hours":24,"hold":0,"start":"fixed","time":"09:00","days":1,"offset":0,"catalog":"Огурцы маринованные","kind":"production"}]}]},{"id":"tube","title":"Таймеры на тубы","description":"На завтра · 09:00","position":2,"active":true,"products":[{"key":"sauce","label":"Соус","position":0,"active":true,"include_all":true,"batch_label":"","rule":"sauce","timers":[{"product":"Соус","hours":24,"hold":0,"start":"fixed","time":"09:00","days":1,"offset":0,"catalog":"","kind":"custom"}]},{"key":"sauce-temper","label":"Темперирование соуса","position":1,"active":true,"include_all":true,"batch_label":"","rule":"sauce-temper","timers":[{"product":"Соус","hours":24,"hold":1,"start":"fixed","time":"09:00","days":1,"offset":0,"catalog":"","kind":"custom"}]},{"key":"parmesan-tube","label":"Пармезан","position":2,"active":true,"include_all":true,"batch_label":"","rule":"parmesan-tube","timers":[{"product":"Пармезан","hours":12,"hold":0,"start":"fixed","time":"09:00","days":1,"offset":0,"catalog":"","kind":"custom"}]},{"key":"parmesan-temper","label":"Темперирование Пармезана","position":3,"active":true,"include_all":true,"batch_label":"","rule":"parmesan-temper","timers":[{"product":"Пармезан","hours":12,"hold":1,"start":"fixed","time":"09:00","days":1,"offset":0,"catalog":"","kind":"custom"}]}]},{"id":"dip","title":"Соусы дип · 5 дней","description":"От момента печати","position":3,"active":true,"products":[{"key":"dip-cheese","label":"Сырный","position":0,"active":true,"include_all":true,"batch_label":"","rule":"dip-cheese","timers":[{"product":"Сырный","hours":120,"hold":0,"start":"now","time":"","days":0,"offset":0,"catalog":"","kind":"custom"}]},{"key":"dip-sweet-chili","label":"Кисло-сладкий чили","position":1,"active":true,"include_all":true,"batch_label":"","rule":"dip-sweet-chili","timers":[{"product":"Кисло-сладкий чили","hours":120,"hold":0,"start":"now","time":"","days":0,"offset":0,"catalog":"","kind":"custom"}]},{"key":"dip-bbq","label":"Барбекю","position":2,"active":true,"include_all":true,"batch_label":"","rule":"dip-bbq","timers":[{"product":"Барбекю","hours":120,"hold":0,"start":"now","time":"","days":0,"offset":0,"catalog":"","kind":"custom"}]},{"key":"dip-honey-mustard","label":"Горчичный мёд","position":3,"active":true,"include_all":true,"batch_label":"","rule":"dip-honey-mustard","timers":[{"product":"Горчичный мёд","hours":120,"hold":0,"start":"now","time":"","days":0,"offset":0,"catalog":"","kind":"custom"}]},{"key":"dip-tomato","label":"Томатный","position":4,"active":true,"include_all":true,"batch_label":"","rule":"dip-tomato","timers":[{"product":"Томатный","hours":120,"hold":0,"start":"now","time":"","days":0,"offset":0,"catalog":"","kind":"custom"}]},{"key":"dip-parmesana","label":"Соус Пармеджана","position":5,"active":true,"include_all":true,"batch_label":"","rule":"dip-parmesana","timers":[{"product":"Соус Пармеджана","hours":120,"hold":0,"start":"now","time":"","days":0,"offset":0,"catalog":"","kind":"custom"}]},{"key":"dip-curry","label":"Соус Карри","position":6,"active":true,"include_all":true,"batch_label":"","rule":"dip-curry","timers":[{"product":"Соус Карри","hours":120,"hold":0,"start":"now","time":"","days":0,"offset":0,"catalog":"","kind":"custom"}]},{"key":"dip-thousand-islands","label":"Соус Тысяча островов","position":7,"active":true,"include_all":true,"batch_label":"","rule":"dip-thousand-islands","timers":[{"product":"Соус Тысяча островов","hours":120,"hold":0,"start":"now","time":"","days":0,"offset":0,"catalog":"","kind":"custom"}]}]}]$seed$::jsonb) loop
 insert into public.quick_tiles(id,title,description,position,active) values(d->>'id',d->>'title',d->>'description',(d->>'position')::int,true);
 insert into public.quick_products(tile_id,key,label,position,active,rule,include_all,batch_label,timers)
 select d->>'id',key,label,position,active,rule,include_all,batch_label,timers from jsonb_populate_recordset(null::public.quick_products,d->'products');
 end loop;
end $$;
create function public.quick_list() returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
 select coalesce(jsonb_agg(to_jsonb(t)||jsonb_build_object('products',
 (select coalesce(jsonb_agg(to_jsonb(p) order by p.position,p.key),'[]') from public.quick_products p where p.tile_id=t.id))
 order by t.position,t.id),'[]') from public.quick_tiles t
$$;
grant execute on function public.quick_list() to anon,authenticated;
commit;
