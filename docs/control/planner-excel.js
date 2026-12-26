/* Excel export for the planner. All time columns represent hours of the business day. */
(function (root) {
  'use strict';
  const days = ['Понедельник','Вторник','Среда','Четверг','Пятница','Суббота','Воскресенье'];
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

  // A leading half-hour starts at :30. A trailing half-hour ends at :30.
  // An isolated 0.5 defaults to the second half (as in the template), except
  // when the exported 30-minute shift was explicitly in the first half.
  function shiftFormula(line,h,row,start,earlyHalf) {
    const first='MIN(IFERROR(MATCH(1,'+line+',0),99),IFERROR(MATCH(0.5,'+line+',0),99))';
    // A continuous shift fills every column from the first to the expected last hour.
    const last='('+first+'+COUNT('+line+')-1)';
    const offset=earlyHalf ? 'IF(AND('+h+'=0.5,'+first+'='+earlyHalf+'),0,' : '';
    const begin='('+start/60+'+'+first+'-1+'+offset+'(1-INDEX('+line+',1,'+first+'))'+(earlyHalf?')':'')+')';
    const finish='('+begin+'+'+h+')';
    const valid='COUNTIF('+line+',1)+COUNTIF('+line+',0.5)=COUNTA('+line+')';
    const gap='OR(COUNTBLANK(INDEX('+line+',1,'+first+'):INDEX('+line+',1,'+last+'))>0,'+finish+'<'+(start/60-1)+'+'+last+'+INDEX('+line+',1,'+last+'))';
    const clock=v=>'INT('+v+')&IF(MOD('+v+',1),":30",":00")';
    return 'IF(NOT('+valid+'),"Проверьте часы",IF('+h+'=0,IF(D'+row+'="","Выходной",D'+row+'),IF('+gap+',"Разрыв!",'+clock(begin)+'&" --- "&'+clock(finish)+')))';
  }

  function addSheets(wb,state,P,slots,labels) {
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
    const times=Array.from({length:(end-start)/60},(_,i)=>start+60*i);
    const first=5,last=first+times.length-1, hours=last+1, shiftCol=last+2;
    const span=r=>col(first)+r+':'+col(last)+r;
    const address=(r,c)=>"'Расстановка'!"+col(c)+r;
    const summaryEnd=count+3,blockHeight=count+9;
    const employeeRow=(dayIndex,i)=>6+dayIndex*blockHeight+i;
    setup(result,3,2,1);
    result.pageSetup.printTitlesRow='1:3';
    result.pageSetup.printArea='A1:J'+(summaryEnd+4);
    result.columns=[4,34,...days.map(()=>20),17].map(width=>({width}));
    band(result,1,1,10,'Расписание с '+week,blue).font={name:'Arial',bold:true,size:14};
    result.getRow(1).height=27;
    for (const [c,text] of [[1,'№'],[2,'Сотрудник'],[10,'Ознакомлен\n(роспись)']]) {
      result.mergeCells(2,c,3,c);
      put(result,2,c,text,yellow,true).alignment={horizontal:'center',vertical:'middle',wrapText:true};
    }
    employees.forEach((e,i)=>{
      const r=i+4;
      result.getRow(r).height=24;
      put(result,r,1,i+1,light);
      put(result,r,2,e.employee_name,undefined,true,true);
      put(result,r,10,null);
    });
    ['Часы','GSPH','SPMH'].forEach((label,i)=>band(result,summaryEnd+i+1,1,2,label,blue));
    band(result,summaryEnd+4,1,10,'Выходной* — по заявке или постоянный. Часы меняйте на листе «Расстановка».',light);
    setup(grid,0,4,0);
    grid.columns=[4,32,7,14,...times.map(()=>7),9,20].map(width=>({width}));
    const offList=list(offTypes);
    const overlap=(s,t)=>s?Math.max(0,Math.min(s.end,t+60)-Math.max(s.start,t))/60:0;
    const sum=values=>values.reduce((a,b)=>a+b,0);

    P.DAYS.forEach((day,index)=>{
      const daily=slots.filter(s=>s.day===day);
      const top=1+index*blockHeight,header=top+4,emp=employeeRow(index,0),total=emp+count,stats=total+1;
      const need=top+2,difference=top+3;
      const range=c=>col(c)+emp+':'+col(c)+(total-1);
      const out=3+index;
      put(result,2,out,days[index],yellow,true);
      put(result,3,out,dates[index],'FFF57B',true);
      if (count) {
        const area=col(out)+'4:'+col(out)+summaryEnd,cell=col(out)+'4';
        highlight(result,area,'OR('+cell+'="Разрыв!",'+cell+'="Проверьте часы")','CF2536',true);
        offTypes.forEach((type,i)=>highlight(result,area,cell+'="'+type+'"',offColors[i],i===1));
      }
      band(grid,top,1,shiftCol,days[index]+', '+dates[index]+(state.preview?'   ТЕСТОВЫЙ ПРИМЕР':''),blue).font={name:'Arial',bold:true,size:13};
      grid.getRow(top).height=23;
      band(grid,top+1,1,4,'1 — час, 0,5 — полчаса',yellow);
      band(grid,need,1,4,'Нужно часов',light);
      band(grid,difference,1,4,'Разница: назначено − нужно',yellow);
      band(grid,total,1,4,'Назначено часов',blue);
      ['№','Сотрудник','Стат.','Без смены'].forEach((name,i)=>put(grid,header,i+1,name,yellow,true));
      put(grid,header,hours,'Часы',yellow,true);
      put(grid,header,shiftCol,'Смена',yellow,true);
      put(grid,top+1,hours,'Всего',yellow,true);
      const dayShifts=employees.map(e=>assignments.get(day+':'+e.employee_profile_id));
      const dayHours=sum(dayShifts.map(s=>s?(s.end-s.start)/60:0));
      let dayNeed=0;
      times.forEach((t,i)=>{
        const c=first+i,letter=col(c);
        const parts=daily.filter(slot=>slot.start>=t&&slot.start<t+60);
        const needed=sum(parts.map(slot=>sum(Object.values(slot.need))*overlap(slot,t)));
        const assigned=sum(dayShifts.map(s=>overlap(s,t)));
        dayNeed+=needed;
        put(grid,top+1,c,P.clock(t),yellow,true);
        put(grid,header,c,P.clock(t),yellow,true);
        put(grid,need,c,needed,light,true);
        put(grid,total,c,count?formula('SUM('+range(c)+')',assigned):0,blue,true);
        put(grid,difference,c,formula(letter+total+'-'+letter+need,assigned-needed),light,true);
        const r=detail.rowCount+1;
        detail.addRow([labels[index],P.clock(t),formula(address(need,c),needed),formula(address(total,c),assigned),
          formula('MAX(C'+r+'-D'+r+',0)',Math.max(needed-assigned,0)),
          formula('MAX(D'+r+'-C'+r+',0)',Math.max(assigned-needed,0)),
          parts.some(slot=>slot.normEstimated)?'Приблизительно':parts.length?'По нормативу':'—']);
      });
      highlight(grid,span(difference),'E'+difference+'<0','FFC4BB');
      highlight(grid,span(difference),'E'+difference+'>0',green);
      put(grid,need,hours,formula('SUM('+span(need)+')',dayNeed),light,true);
      put(grid,total,hours,formula('SUM('+span(total)+')',dayHours),blue,true);
      put(grid,difference,hours,formula('SUM('+span(difference)+')',dayHours-dayNeed),yellow,true);
      if (count) {
        const area='E'+emp+':'+col(last)+(total-1);
        highlight(grid,area,'E'+emp+'=1',green);
        highlight(grid,area,'E'+emp+'=0.5',yellow);
        grid.dataValidations.add(area,{type:'custom',allowBlank:true,formulae:['OR(E'+emp+'=1,E'+emp+'=0.5)'],
          showErrorMessage:true,errorTitle:'Проверьте часы',error:'Введите 1 или 0,5 либо очистите ячейку.'});
        offTypes.slice(1).forEach((type,i)=>highlight(grid,'D'+emp+':D'+(total-1),'D'+emp+'="'+type+'"',offColors[i+1],i===0));
        const cell=col(shiftCol)+emp;
        highlight(grid,range(shiftCol),'OR('+cell+'="Разрыв!",'+cell+'="Проверьте часы")','FFC4BB');
      }
      employees.forEach((e,i)=>{
        const row=emp+i,s=dayShifts[i],off=offLabel(e,day),status=state.config.skills?.[e.employee_profile_id]?.training?'TRN':e.work_type;
        const line=span(row),h=col(hours)+row;
        put(grid,row,1,i+1,light);
        put(grid,row,2,e.employee_name,undefined,false,true);
        put(grid,row,3,status||'',light);
        grid.getRow(row).height=18;
        put(grid,row,4,off==='Выходной'?null:off,light).dataValidation=offList;
        times.forEach((t,j)=>put(grid,row,first+j,overlap(s,t)||null,j%2?light:undefined));
        const worked=s?(s.end-s.start)/60:0;
        put(grid,row,hours,formula('SUM('+line+')',worked),light,true);
        const earlyHalf=worked===0.5&&s.start%60===0?(s.start-start)/60+1:null;
        const expr=shiftFormula(line,h,row,start,earlyHalf);
        const clock=t=>P.clock(t).replace(/^0(?=\d:)/,'');
        const cached=s?clock(s.start)+' --- '+clock(s.end):off;
        put(grid,row,shiftCol,formula(expr,cached),light,true);
        put(result,i+4,out,formula(address(row,shiftCol),cached),undefined,true);
        plan.getCell(i+3,index+3).value=formula(address(row,shiftCol),cached);
        plan.getCell(i+3,index+3).fill=fill('FFFFFF');
      });

      const dayRef=col(hours)+total;
      const linkHours=()=>formula(address(total,hours),dayHours);
      put(result,summaryEnd+1,out,linkHours(),light,true);
      plan.getCell(count+3,out).value=linkHours();
      // Sales and checks still use the original half-hour forecast.
      [['Чеки','E','checks','GSPH'],['Т/О','D','revenue','SPMH']].forEach(([title,letter,key,rate],i)=>{
        const value=sum(daily.map(slot=>slot[key]));
        const area="'Прогноз'!"+letter+'2:'+letter+(slots.length+1);
        const condition="'Прогноз'!A2:A"+(slots.length+1);
        const source=slots.length?'SUMIF('+condition+',"'+labels[index]+'",'+area+')':'0';
        const c=1+i*8;
        band(grid,stats,c,c+1,title,light);
        band(grid,stats,c+2,c+3,formula(source,value),light).numFmt='#,##0.0';
        band(grid,stats,c+4,c+5,rate,blue);
        const expr=daily.length?'IF('+dayRef+'=0,"—",'+col(c+2)+stats+'/'+dayRef+')':'"—"';
        const metric=dayHours&&daily.length?value/dayHours:'—';
        band(grid,stats,c+6,c+7,formula(expr,metric),light).numFmt='0.0';
        const linked=()=>formula(address(stats,c+6),metric);
        put(result,summaryEnd+2+i,out,linked(),light,true).numFmt='0.0';
        plan.getCell(count+5-i,out).value=linked();
      });
      band(grid,stats+1,1,shiftCol,'Пустая ячейка — не работает. «Разрыв!» — проверьте часы внутри смены. Правки в Excel не публикуются в боте.',light);
      if (index<6) grid.getRow(stats+1).addPageBreak();
      else grid.pageSetup.printArea='A1:'+col(shiftCol)+(stats+1);
    });
    employees.forEach((e,i)=>{
      const refs=P.DAYS.map((_,j)=>address(employeeRow(j,i),hours));
      const sum=shifts.filter(s=>String(s.employeeId)===String(e.employee_profile_id)).reduce((n,s)=>n+(s.end-s.start)/60,0);
      plan.getCell(i+3,10).value=formula('SUM('+refs.join(',')+')',sum);
    });

  }
  root.BK8PlannerExcel={addSheets};
  if(typeof module!=='undefined') module.exports=root.BK8PlannerExcel;
})(typeof window==='undefined'?globalThis:window);
