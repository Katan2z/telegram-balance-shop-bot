const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const ExcelJS=require('../.audit-runtime/node_modules/exceljs/dist/exceljs.min.js');
const P=require('../docs/control/planner-engine.js');
const BK8PlannerExcel=require('../docs/control/planner-excel.js');
const source=fs.readFileSync('docs/control/planner-ui.js','utf8');
const slice=(from,to)=>source.slice(source.indexOf(from),source.indexOf(to,source.indexOf(from)));
const config=P.defaults();
config.reviewed=true;
config.spmh=100;
P.DAYS.forEach(day=>config.forecasts[day]={revenue:9000,checks:450});
const employees=Array.from({length:25},(_,i)=>({
  employee_profile_id:i+1,employee_name:'Сотрудник '+(i+1),work_type:'FT',
  availability:{mon:'ФТ',tue:'Выходной',wed:'Отпуск',thu:'Б/Л',sun:'ФТ'},regular_days_off:{fri:true}
}));
function shift(employeeId,day,start,end){
  const positions={};
  for(let t=start;t<end;t+=30)positions[t]=t<600?'kitchen':'cashier';
  return {employeeId,day,start,end,positions};
}
const shifts=[shift('1','mon',450,660),shift(2,'mon',1200,1440),shift(1,'sun',1350,1470),shift(3,'wed',480,510),shift(4,'wed',510,540)];
async function generate(state){
  let blob;
  const report=()=>{const d=P.demand(state.config);return {d,r:P.evaluate(state.config,state.employees,state.shifts,d.slots)};};
  const context={window:{BK8PlannerExcel,ExcelJS},ExcelJS,state,P,report,Blob,
    labels:['ПН','ВТ','СР','ЧТ','ПТ','СБ','ВС'],setTimeout:()=>{},
    URL:{createObjectURL:b=>{blob=b;}},document:{createElement:()=>({click(){}})}};
  // ExcelJS checks arrays with instanceof, so the exporter and ExcelJS must share a realm.
  const run=vm.compileFunction(slice('  function dayDate(','  function rosterMarkup(')+
    slice('  async function exportExcel()', '  async function mount(')+';return exportExcel()',Object.keys(context));
  await run(...Object.values(context));
  const buffer=Buffer.from(await blob.arrayBuffer());
  const wb=new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  return {wb,buffer};
}
(async()=>{
  const state={config,employees,shifts,week:'2026-12-28',version:2,preview:true};
  const {wb,buffer}=await generate(state);
  if(process.argv[2]) fs.writeFileSync(process.argv[2],buffer);
  assert.deepEqual(wb.worksheets.map(s=>s.name),['Расписание','Покрытие','Прогноз','Расстановка','Итог']);
  const grid=wb.getWorksheet('Расстановка'),result=wb.getWorksheet('Итог');
  assert.equal(wb.getWorksheet('Прогноз').getCell('A2').value,'ПН');
  assert.equal(wb.getWorksheet('Расписание').getCell('B3').value,'Сотрудник 1');
  assert.match(result.getCell('A1').value,/28.12.2026.*03.01.2027.*ТЕСТОВЫЙ/);
  assert.equal(result.getCell('C4').result,'7:30 --- 11:00');
  assert.equal(result.getCell('C5').result,'20:00 --- 24:00');
  assert.equal(result.getCell('D4').result,'Выходной*');
  assert.equal(result.getCell('E4').result,'Отпуск');
  assert.equal(result.getCell('F4').result,'Б/Л');
  assert.equal(result.getCell('G4').result,'Выходной*');
  assert.equal(result.getCell('H4').result,'Выходной');
  assert.equal(result.getCell('I4').result,'22:30 --- 24:30');
  assert.equal(result.getCell('J4').value,null);
  assert.equal(result.getCell('E6').result,'8:00 --- 8:30');
  assert.equal(result.getCell('E7').result,'8:30 --- 9:00');
  assert.equal(result.getCell('C29').result,7.5);
  assert.ok(Math.abs(result.getCell('C30').result-60)<0.001);
  assert.ok(Math.abs(result.getCell('C31').result-1200)<0.001);
  assert.equal(result.getCell('D30').result,'—');
  assert.deepEqual(grid.getRow(5).values.slice(5,11),['06:00','07:00','08:00','09:00','10:00','11:00']);
  assert.deepEqual([5,6,7,8,9,10].map(c=>grid.getCell(6,c).value),[null,0.5,1,1,1,null]);
  assert.equal(grid.getCell('F6').dataValidation.type,'custom');
  assert.equal(grid.getCell('F31').result,0.5);
  assert.equal(grid.getCell('F4').result,-1.5);
  assert.equal(grid.getCell('X6').result,3.5);
  assert.equal(grid.getCell('W210').value,0.5);
  assert.match(result.getCell('C4').formula,/Расстановка/);
  assert.match(grid.getCell('Y6').formula,/Разрыв!/);
  assert.equal(wb.getWorksheet('Расписание').getCell('J3').result,5.5);
  const detail=wb.getWorksheet('Покрытие');
  assert.equal(detail.getCell('C3').result,2);
  assert.equal(detail.getCell('D3').result,0.5);
  assert.equal(detail.getCell('E3').result,1.5);
  assert.match(detail.getCell('D3').formula,/Расстановка/);
  assert.equal(detail.rowCount,1+7*19);
  assert.equal(result.pageSetup.orientation,'landscape');
  const empty=await generate({...state,employees:[],shifts:[]});
  assert.equal(empty.wb.getWorksheet('Итог').getCell('C4').result,0);
  await assert.rejects(generate({...state,shifts:[shifts[0],shifts[0]]}),/повторяющиеся/);
  const team=employees.map((e,i)=>({
    ...e,availability:Object.fromEntries(P.DAYS.map((day,j)=>[day,(i+j)%5===0?'Выходной':i%3===0?'8:30-16:30':'ФТ'])),
    regular_days_off:{}
  }));
  config.skills=Object.fromEntries(team.map(e=>[e.employee_profile_id,{roles:['kitchen','cashier']}]));
  const auto=P.generate(config,team);
  assert.ok(auto.shifts.length>0);
  const demo=await generate({...state,employees:team,shifts:auto.shifts});
  const hours=Array.from({length:7},(_,i)=>demo.wb.getWorksheet('Итог').getCell(29,3+i).result);
  assert.equal(hours.reduce((sum,h)=>sum+h,0),auto.report.hours);
  if(process.argv[3]) fs.writeFileSync(process.argv[3],demo.buffer);
  console.log('Planner Excel export passed');
})().catch(err=>{console.error(err);process.exitCode=1;});
