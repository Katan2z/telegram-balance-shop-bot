/* Excel export for the planner. All time columns represent half-hours of the business day. */
(function (root) {
  'use strict';
  const days = ['Понедельник','Вторник','Среда','Четверг','Пятница','Суббота','Воскресенье'];
  const roles = [
    ['receiving','DEL','Приёмка'], ['cashier','C','Касса, сборка, выдача'],
    ['kitchen','K','Кухня'], ['hall','LL','Зал'], ['drive','DR','Драйв'],
    ['delivery','AD','Доставка'], ['night','NGH','Ночная смена']
  ];
  const codes = Object.fromEntries(roles.map(([id,code]) => [id,code]));
  const blue='B5C9E6', yellow='FFE498', light='F1F6FC', green='CDEEDB';
  const fill = color => ({type:'pattern',pattern:'solid',fgColor:{argb:'FF'+color}});
  const edge = {style:'thin',color:{argb:'FFC1C9D3'}};
  const formula = (formula,result) => ({formula,result});
  const col = n => n ? col(Math.floor((n-1)/26))+String.fromCharCode(65+(n-1)%26) : '';
  const offTypes = ['Выходной','Выходной*','Отпуск','Б/Л','Тренинг'];
  const offColors = ['FFD8B6','CF2536','8DD9FF','D5CDF9','CDEEDB'];
  function offLabel(employee,day) {
    const raw = String(employee.availability?.[day]||'').trim().toLowerCase();
    if (['отпуск','от'].includes(raw)) return 'Отпуск';
    if (raw==='б/л') return 'Б/Л';
    if (raw==='тренинг') return 'Тренинг';
    return employee.regular_days_off?.[day] || /^(выходной\*?|вых)$/.test(raw) ? 'Выходной*' : 'Выходной';
  }
  function put(sheet,r,c,value,color,bold=false,left=false) {
    const cell=sheet.getCell(r,c);
    cell.value=value;
    cell.font={name:'Arial',size:10,bold,color:{argb:'FF172A42'}};
    cell.alignment={horizontal:left?'left':'center',vertical:'middle',shrinkToFit:true};
    cell.border={left:edge,right:edge,top:edge,bottom:edge};
    if (color) cell.fill=fill(color);
    return cell;
  }
  function band(sheet,r,from,to,text,color) {
    sheet.mergeCells(r,from,r,to);
    return put(sheet,r,from,text,color,true);
  }
  function list(values) {
    return {type:'list',allowBlank:true,formulae:['"'+values.join(',')+'"'],
      showErrorMessage:true,errorTitle:'Нет такого значения',error:'Выберите значение из списка или очистите ячейку.'};
  }
  function highlight(sheet,ref,test,color,white=false) {
    const style={fill:{type:'pattern',pattern:'solid',bgColor:{argb:'FF'+color}}};
    if (white) style.font={bold:true,color:{argb:'FFFFFFFF'}};
    sheet.addConditionalFormatting({ref,rules:[{type:'expression',formulae:[test],style}]});
  }
  function setup(sheet,rows,cols,height) {
    sheet.views=[{state:'frozen',xSplit:cols,ySplit:rows,showGridLines:false}];
    sheet.pageSetup={paperSize:9,orientation:'landscape',fitToPage:true,fitToWidth:1,
      fitToHeight:height,horizontalCentered:true,
      margins:{left:.2,right:.2,top:.3,bottom:.3,header:.1,footer:.1}};
  }

  function addSheets(wb,state,P,slots,coverage) {
    const {employees,shifts}=state;
    const plan=wb.getWorksheet('Расписание'), detail=wb.getWorksheet('Покрытие');
    const grid=wb.addWorksheet('Расстановка'), result=wb.addWorksheet('Итог');
    wb.calcProperties.fullCalcOnLoad=true;
    wb.views=[{activeTab:result.id-1,firstSheet:0,visibility:'visible'}];
    const dates=days.map((_,i)=>new Date(Date.parse(state.week+'T00:00:00Z')+86400000*i)
      .toLocaleDateString('ru-RU',{timeZone:'UTC'}));
    const week=dates[0]+' — '+dates[6]+(state.preview?'   ·   ТЕСТОВЫЙ ПРИМЕР':'   ·   Черновик '+state.version);
    const count=employees.length;
    const assignments=new Map();
    let start=360,end=1440;
    for (const interval of [...slots,...shifts]) {
      if (![interval.start,interval.end].every(v=>Number.isInteger(v)&&v>=0&&v<=2880&&v%30===0)
          || interval.start>=interval.end) throw Error('Проверьте время смен и часы работы перед выгрузкой.');
      start=Math.min(start,Math.floor(interval.start/60)*60);
      end=Math.max(end,Math.ceil(interval.end/60)*60);
    }
    const ids=new Set(employees.map(e=>String(e.employee_profile_id)));
    for (const shift of shifts) {
      const key=shift.day+':'+shift.employeeId;
      if (!ids.has(String(shift.employeeId))||!P.DAYS.includes(shift.day)||assignments.has(key))
        throw Error('Проверьте список сотрудников и повторяющиеся смены перед выгрузкой.');
      assignments.set(key,shift);
    }
    const times=Array.from({length:(end-start)/30},(_,i)=>start+30*i);
    const first=5,last=first+times.length-1, hours=last+1, position=last+2, shiftCol=last+3;
    const span=r=>col(first)+r+':'+col(last)+r;
    const address=(r,c)=>"'Расстановка'!"+col(c)+r;
    const summaryEnd=count+3,blockHeight=count+16;
    const employeeRow=(dayIndex,i)=>12+dayIndex*blockHeight+i;
    setup(result,3,2,1);
    result.pageSetup.printTitlesRow='1:3';
    result.pageSetup.printArea='A1:Q'+(summaryEnd+4);
    result.columns=[4,34,...days.flatMap(()=>[17,6]),17].map(width=>({width}));
    band(result,1,1,17,'Расписание с '+week,blue).font={name:'Arial',bold:true,size:14};
    result.getRow(1).height=27;
    for (const [c,text] of [[1,'№'],[2,'Сотрудник'],[17,'Ознакомлен\n(роспись)']]) {
      result.mergeCells(2,c,3,c);
      put(result,2,c,text,yellow,true).alignment={horizontal:'center',vertical:'middle',wrapText:true};
    }
    employees.forEach((e,i)=>{
      const r=i+4;
      result.getRow(r).height=24;
      put(result,r,1,i+1,light);
      put(result,r,2,e.employee_name,undefined,true,true);
      put(result,r,17,null);
    });
    ['Часы','GSPH','SPMH'].forEach((label,i)=>band(result,summaryEnd+i+1,1,2,label,blue));
    band(result,summaryEnd+4,1,17,'Выходной* — по заявке или постоянный.   Часы и позиции меняйте на листе «Расстановка».',light);
    setup(grid,0,4,0);
    grid.columns=[4,32,7,13,...times.map(()=>4.7),8,12,19].map(width=>({width}));
    const roleList=list(roles.map(r=>r[1])),offList=list(offTypes);
    const lookup=new Map();

    P.DAYS.forEach((day,index)=>{
      const daily=slots.filter(s=>s.day===day);
      const slotByTime=new Map(daily.map(s=>[s.start,s]));
      const top=1+index*blockHeight,header=top+10,emp=employeeRow(index,0),total=emp+count,stats=total+1;
      const range=c=>col(c)+emp+':'+col(c)+(total-1);
      const out=3+index*2;
      band(result,2,out,out+1,days[index],yellow);
      band(result,3,out,out+1,dates[index],'FFF57B');
      if (count) highlight(result,col(out)+'4:'+col(out+1)+summaryEnd,'$'+col(out)+'4="Разрыв!"','CF2536',true);
      if (count) offTypes.forEach((type,i)=>highlight(result,col(out)+'4:'+col(out+1)+summaryEnd,
        '$'+col(out)+'4="'+type+'"',offColors[i],i===1));
      band(grid,top,1,shiftCol,days[index]+'   •   '+dates[index]+'     |     '+week,blue).font={name:'Arial',bold:true,size:13};
      grid.getRow(top).height=23;
      band(grid,top+1,1,3,'Потребность по позициям, чел.',yellow);
      put(grid,top+1,4,'Код',yellow,true);
      put(grid,top+1,hours,'Часы',yellow,true);
      band(grid,top+1,position,shiftCol,'За день',yellow);
      const needTotals=times.map(()=>0);
      roles.forEach(([id,code,title],ri)=>{
        const row=top+2+ri;
        band(grid,row,1,3,title,light);
        put(grid,row,4,code,blue,true);
        let sum=0;
        times.forEach((t,i)=>{
          const c=first+i,need=slotByTime.get(t)?.need?.[id]||0;
          needTotals[i]+=need;
          sum+=need/2;
          put(grid,row,c,need,i%2?light:undefined).numFmt='0;-0;;@';
          lookup.set(day+':'+t+':'+id,{need:address(row,c),staff:"'Расстановка'!"+range(c),code});
        });
        put(grid,row,hours,formula('SUM('+span(row)+')/2',sum),light,true).numFmt='0.0';
      });
      const dayShifts=employees.map(e=>assignments.get(day+':'+e.employee_profile_id));
      const assigned=times.map(t=>dayShifts.filter(s=>s&&s.start<=t&&t<s.end).length);
      const dayHours=assigned.reduce((sum,n)=>sum+n/2,0);
      const difference=top+9;
      band(grid,difference,1,4,'Разница: назначено − нужно',yellow);
      band(grid,total,1,4,'Назначено, чел.',blue);
      ['№','Сотрудник','Стат.','Без смены'].forEach((name,i)=>put(grid,header,i+1,name,yellow,true));
      ['Часы','Позиция','Итог'].forEach((name,i)=>put(grid,header,hours+i,name,yellow,true));
      times.forEach((t,i)=>{
        const c=first+i,letter=col(c);
        if (!i || t%60===0) band(grid,top+1,c,c+1,P.clock(t),yellow);
        put(grid,header,c,t%60===0?P.clock(t):':30',t%60===0?yellow:'FFF5C9',true);
        put(grid,total,c,count?formula('COUNTA('+range(c)+')',assigned[i]):0,blue,true);
        put(grid,difference,c,formula(letter+total+'-SUM('+letter+(top+2)+':'+letter+(top+8)+')',assigned[i]-needTotals[i]),light,true);
      });
      highlight(grid,span(difference),'E'+difference+'<0','FFC4BB');
      highlight(grid,span(difference),'E'+difference+'>0',green);
      put(grid,total,hours,formula('SUM('+span(total)+')/2',dayHours),blue,true).numFmt='0.0';
      put(grid,difference,hours,formula('SUM('+span(difference)+')/2',dayHours-needTotals.reduce((s,n)=>s+n/2,0)),yellow,true).numFmt='0.0';
      if (count) {
        const area='E'+emp+':'+col(last)+(total-1);
        highlight(grid,area,'E'+emp+'<>""',green);
        offTypes.slice(1).forEach((type,i)=>highlight(grid,'D'+emp+':D'+(total-1),'D'+emp+'="'+type+'"',offColors[i+1],i===0));
        highlight(grid,col(shiftCol)+emp+':'+col(shiftCol)+(total-1),col(shiftCol)+emp+'="Разрыв!"','FFC4BB');
      }
      employees.forEach((e,i)=>{
        const row=emp+i,s=dayShifts[i],off=offLabel(e,day),status=state.config.skills?.[e.employee_profile_id]?.training?'TRN':e.work_type;
        const line=span(row),h=col(hours)+row,used=new Set();
        put(grid,row,1,i+1,light);
        put(grid,row,2,e.employee_name,undefined,false,true);
        put(grid,row,3,status||'',light);
        grid.getRow(row).height=20;
        put(grid,row,4,off==='Выходной'?null:off,light).dataValidation=offList;
        times.forEach((t,j)=>{
          let code=null;
          if (s && s.start<=t && t<s.end) {
            code=codes[s.positions?.[t]];
            if (!code) throw Error('Не указана позиция: '+e.employee_name+', '+days[index]+' '+P.clock(t));
            used.add(code);
          }
          put(grid,row,first+j,code,j%2?light:undefined).dataValidation=roleList;
        });
        const worked=s?(s.end-s.start)/60:0;
        put(grid,row,hours,formula('COUNTA('+line+')/2',worked),light,true).numFmt='0.0';
        const roleText=roles.map(r=>r[1]).filter(code=>used.has(code)).join('/');
        const roleFormula=roles.map(([,code])=>'IF(COUNTIF('+line+',"'+code+'"),"/'+code+'","")').join('&');
        put(grid,row,position,formula('MID('+roleFormula+',2,60)',roleText),light,true);
        // Keep 24:00 and later on the business date. Never print an uninterrupted shift across a gap.
        const begin='(MATCH("*",'+line+',0)-1+'+start/30+')';
        const finish='(LOOKUP(2,1/('+line+'<>""),COLUMN('+line+'))-'+(first-1)+'+'+start/30+')';
        const textTime=v=>'INT('+v+'/2)&IF(MOD('+v+',2),":30",":00")';
        const expr='IF('+h+'=0,IF(D'+row+'="","Выходной",D'+row+'),IF('+finish+'-'+begin+'<>'+h+'*2,"Разрыв!",'+textTime(begin)+'&" --- "&'+textTime(finish)+'))';
        const clock=t=>P.clock(t).replace(/^0(?=\d:)/,'');
        const cached=s?clock(s.start)+' --- '+clock(s.end):off;
        put(grid,row,shiftCol,formula(expr,cached),light,true);
        put(result,i+4,out,formula(address(row,shiftCol),cached),undefined,true);
        put(result,i+4,out+1,formula(address(row,position),roleText));
        plan.getCell(i+3,index+3).value=formula(address(row,shiftCol),cached);
        plan.getCell(i+3,index+3).fill=fill('FFFFFF');
      });

      const metrics=[['Т/О','D','revenue'],['Чеки','E','checks']];
      const values=metrics.map(([label,letter,key],i)=>{
        const value=daily.reduce((sum,s)=>sum+s[key],0);
        const area="'Прогноз'!"+letter+'2:'+letter+(slots.length+1);
        const condition="'Прогноз'!A2:A"+(slots.length+1);
        const source=slots.length?'SUMIF('+condition+',"'+['ПН','ВТ','СР','ЧТ','ПТ','СБ','ВС'][index]+'",'+area+')':'0';
        put(grid,top+2+i,position,label,light,true);
        put(grid,top+2+i,shiftCol,formula(source,value),light,true).numFmt='#,##0.0';
        return value;
      });
      const dayRef=col(hours)+total;
      const night=times.reduce((n,t)=>n+dayShifts.filter(s=>s&&s.start<=t&&s.end>t&&s.positions[t]==='night').length/2,0);
      const nightExpr=count?'COUNTIF(E'+emp+':'+col(last)+(total-1)+',"NGH")/2':'0';
      for (const [j,label,value,expr] of [
        [0,'Часы',dayHours,dayRef],
        [1,'GSPH',dayHours&&daily.length?values[1]/dayHours:'—','IF(OR('+dayRef+'=0,'+daily.length+'=0),"—",'+col(shiftCol)+(top+3)+'/'+dayRef+')'],
        [2,'SPMH',dayHours&&daily.length?values[0]/dayHours:'—','IF(OR('+dayRef+'=0,'+daily.length+'=0),"—",'+col(shiftCol)+(top+2)+'/'+dayRef+')'],
        [3,'Ночь',night,nightExpr],
        [4,'День',dayHours-night,dayRef+'-'+col(shiftCol)+(top+7)]
      ]) {
        const row=top+4+j;
        put(grid,row,position,label,light,true);
        put(grid,row,shiftCol,formula(expr,value),blue,true).numFmt='0.0';
        if (j<3) {
          const linked=()=>formula(address(row,shiftCol),value);
          band(result,summaryEnd+j+1,out,out+1,linked(),light).numFmt='0.0';
          plan.getCell(count+3+[0,2,1][j],index+3).value=linked();
        }
      }
      band(grid,stats,1,shiftCol,'Одна ячейка = 30 минут. Выберите код позиции из списка. Delete убирает полчаса. «Без смены» применяется, если вся строка пуста.',yellow);
      band(grid,stats+1,1,shiftCol,'Красный минус — не хватает людей. «Разрыв!» — проверьте пустые ячейки внутри смены. Правки в файле не публикуются в боте.',light);
      if (index<6) grid.getRow(stats+1).addPageBreak();
      else grid.pageSetup.printArea='A1:'+col(shiftCol)+(stats+1);
    });
    employees.forEach((e,i)=>{
      const refs=P.DAYS.map((_,j)=>address(employeeRow(j,i),hours));
      const sum=shifts.filter(s=>String(s.employeeId)===String(e.employee_profile_id)).reduce((n,s)=>n+(s.end-s.start)/60,0);
      plan.getCell(i+3,10).value=formula('SUM('+refs.join(',')+')',sum);
    });
    coverage.forEach((entry,i)=>{
      const link=lookup.get(entry.day+':'+entry.start+':'+entry.role),r=i+2;
      detail.getCell(r,4).value=formula(link.need,entry.needed);
      detail.getCell(r,5).value=formula(count?'COUNTIF('+link.staff+',"'+link.code+'")':'0',entry.assigned);
      detail.getCell(r,6).value=formula('MAX(D'+r+'-E'+r+',0)',entry.missing);
      detail.getCell(r,7).value=formula('MAX(E'+r+'-D'+r+',0)',entry.excess);
    });
  }
  root.BK8PlannerExcel={addSheets};
  if(typeof module!=='undefined') module.exports=root.BK8PlannerExcel;
})(typeof window==='undefined'?globalThis:window);
