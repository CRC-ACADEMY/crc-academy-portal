(() => {
  const $ = id => document.getElementById(id);
  const names = {dance:"Spring Boots",range:"Chan Airgun Shooting Range"};
  const logos = {dance:"../spring-boots.jpg",range:"../chan-airgun-entrance.jpg"};
  const dateKey = d => [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
  const today = dateKey(new Date());
  const entryView=new URLSearchParams(window.location.search).get("workspace");
  let page = entryView==="owner"?"Overview":entryView==="student"?"My overview":"Welcome", filter = "all", chosen = today, month = today.slice(0,7), search = "", feeMonth = today.slice(0,7);
  const students = [
    {id:"SB001",name:"Aanya Rao",academy:"dance",fee:1500},
    {id:"SB002",name:"Meera Shah",academy:"dance",fee:1800},
    {id:"SB003",name:"Riya Nair",academy:"dance",fee:1500},
    {id:"CA001",name:"Arjun Das",academy:"range",fee:2200},
    {id:"CA002",name:"Kabir Sen",academy:"range",fee:2000},
    {id:"CA003",name:"Nisha Roy",academy:"range",fee:2200}
  ];
  const attendance = {};
  attendance[today] = {SB001:{mark:"Present",note:""},SB002:{mark:"Present",note:""},SB003:{mark:"Absent",note:""},CA001:{mark:"Present",note:""},CA002:{mark:"Present",note:""}};
  const payments = [
    {id:"SB001",amount:1500,method:"Cash",date:today},
    {id:"CA001",amount:2200,method:"Online",date:today}
  ];
  const achievements = [], qr = {}, qrFiles = {};
  const schedules = [
    {academy:"dance",title:"Dance practice",date:today,time:"16:00",location:"Studio",note:""},
    {academy:"range",title:"Academy session",date:today,time:"17:30",location:"Classroom",note:""}
  ];
  const progress = [
    {id:"SB001",date:today,topic:"Class progress",note:"Completed the planned practice session."}
  ];
  const homework = [
    {id:"SB001",title:"Practice reflection",details:"Write a short reflection on this week’s class.",due:today,submission:""}
  ];
  const messages = [], paymentRequests = [], resources = [];
  let view=entryView==="student"?"student":"owner", previewId="SB001", threadId="";
  let studentMonth=today.slice(0,7), studentDay=today;
  let db = null, ready = false;
  let updates=null, pendingRefresh=false;
  try {updates=new BroadcastChannel("academy-public-preview-updates");} catch (_) {}
  const drafts={}, mediaURLs=[];
  const pages = [["Overview","◫"],["Students","♙"],["Attendance","▦"],["Schedule","◷"],["Fees","₹"],["Progress","↗"],["Courses","▣"],["Homework","✎"],["Messages","✉"],["Payment reviews","✓"],["Achievements","☆"],["Reports","▤"],["Academies","◈"]];
  const studentPages = [["My overview","◫"],["My performance","↗"],["My fees","₹"],["Courses","▣"],["Homework","✎"],["Messages","✉"]];
  const money = n => new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0}).format(n);
  const monthName = key => new Date(key+"-01T12:00:00").toLocaleDateString("en-IN",{month:"long",year:"numeric"});
  function el(tag, props, ...children) {
    const n = document.createElement(tag);
    Object.entries(props || {}).forEach(([k,v]) => {
      if(k.startsWith("on")) n.addEventListener(k.slice(2),v);
      else if(k === "class") n.className = v;
      else if(k === "text") n.textContent = v;
      else if(k === "value") n.value = v;
      else if(v !== false && v != null) n.setAttribute(k,v === true ? "" : v);
    });
    children.flat(Infinity).forEach(c => {if(c != null) n.append(c instanceof Node ? c : document.createTextNode(String(c)));});
    return n;
  }
  const btn = (label,fn,style="btn") => el("button",{type:"button",class:style,onclick:fn},label);
  const visible = () => students.filter(s => filter === "all" || s.academy === filter);
  const student = id => students.find(s => s.id === id);
  const pill = (text,style="") => el("span",{class:"pill "+style},text);
  const card = (...children) => el("div",{class:"card"},children);
  const head = (title,desc,actions=[]) => el("div",{class:"section-head"},el("div",{},el("h2",{},title),el("p",{},desc)),el("div",{class:"toolbar"},actions));
  const field = (label,input) => el("label",{class:"field"},label,input);
  const input = (value="",type="text",extra={}) => el("input",{type,value,...extra});
  function select(options,value) {
    const n=el("select",{},options.map(([v,label])=>el("option",{value:v},label)));
    n.value=value; return n;
  }
  function toast(text) {
    const n=$("message"); n.textContent=text; n.style.display="block";
    clearTimeout(toast.timer); toast.timer=setTimeout(()=>n.style.display="none",2600);
  }
  function snapshot() {
    return {students,attendance,payments,schedules,progress,homework,messages,resources,
      paymentRequests:paymentRequests.map(({id,amount,method,date,reference,status,file})=>({id,amount,method,date,reference,status,file})),
      achievements:achievements.map(({id,title,file,video})=>({id,title,file,video})),qrFiles};
  }
  function persist() {
    if(!ready || !db)return;
    try {
      const tx=db.transaction("workspace","readwrite");
      tx.objectStore("workspace").put(snapshot(),"current");
      tx.onerror=()=>{$("storage-status").textContent="Changes could not be saved";};
      tx.oncomplete=()=>{$("storage-status").textContent="Saved on this browser";if(updates)updates.postMessage("updated");};
    } catch (_) {$("storage-status").textContent="Changes could not be saved";}
  }
  function restore(data) {
    if(!data)return;
    for(const [target,source] of [[students,data.students],[payments,data.payments],[schedules,data.schedules],[progress,data.progress],[homework,data.homework],[messages,data.messages],[paymentRequests,data.paymentRequests],[resources,data.resources]]) {
      if(Array.isArray(source))target.splice(0,target.length,...source);
    }
    if(data.attendance){Object.keys(attendance).forEach(k=>delete attendance[k]);Object.assign(attendance,data.attendance);}
    if(Array.isArray(data.achievements)){
      achievements.forEach(a=>{if(a.url)URL.revokeObjectURL(a.url);});
      achievements.splice(0,achievements.length,...data.achievements.filter(a=>a.file).map(a=>({...a,url:URL.createObjectURL(a.file)})));
    }
    if(data.qrFiles){
      Object.values(qr).forEach(url=>URL.revokeObjectURL(url));
      Object.keys(qr).forEach(k=>delete qr[k]);Object.keys(qrFiles).forEach(k=>delete qrFiles[k]);
      Object.entries(data.qrFiles).forEach(([k,file])=>{if(file){qrFiles[k]=file;qr[k]=URL.createObjectURL(file);}});
    }
  }
  function refreshLocal() {
    if(!db||!ready)return;
    if($("dialog").open){pendingRefresh=true;return;}
    pendingRefresh=false;
    const read=db.transaction("workspace","readonly").objectStore("workspace").get("current");
    read.onsuccess=()=>{restore(read.result);render(false);};
  }
  if(updates)updates.onmessage=()=>refreshLocal();
  $("dialog").addEventListener("close",()=>{if(pendingRefresh)refreshLocal();});
  function openWorkspace() {
    try {
      const request=indexedDB.open("academy-public-preview-workspace",1);
      request.onupgradeneeded=()=>request.result.createObjectStore("workspace");
      request.onsuccess=()=>{
        db=request.result;
        const read=db.transaction("workspace","readonly").objectStore("workspace").get("current");
        read.onsuccess=()=>{restore(read.result);ready=true;$("storage-status").textContent="Saved on this browser";render();};
        read.onerror=()=>{db=null;$("storage-status").textContent="Local records could not be loaded";render(false);};
      };
      request.onerror=()=>{$("storage-status").textContent="Session only · storage unavailable";render(false);};
      request.onblocked=()=>{$("storage-status").textContent="Close other preview tabs to load records";};
    } catch (_) {$("storage-status").textContent="Session only · storage unavailable";render(false);}
  }
  function modal(title,fields,save,label="Save") {
    $("dialog-content").replaceChildren(el("h2",{},title),...fields);
    $("save").textContent=label;
    $("dialog-form").onsubmit=e=>{e.preventDefault(); if(save() !== false) $("dialog").close();};
    $("dialog").showModal();
  }
  $("cancel").onclick=()=>$("dialog").close();
  function navigate(p) {page=p; search=""; render();}
  $("academy-filter").onchange=e=>{filter=e.target.value; search=""; render();};
  $("entrance-home").onclick=()=>{window.location.href="index.html";};
  $("student-picker").onchange=e=>{previewId=e.target.value;render();};
  function render(save=true) {
    mediaURLs.splice(0).forEach(url=>URL.revokeObjectURL(url));
    const welcome=page==="Welcome";
    document.body.classList.toggle("at-entrance",welcome);
    $("entrance").hidden=!welcome;
    if(welcome){if(save)persist();return;}
    $("workspace-view").textContent=view==="student"?"Student preview":"Owner workspace";
    if(!student(previewId))previewId=students[0]?.id||"";
    $("academy-control").hidden=view==="student";
    $("student-control").hidden=view!=="student";
    $("student-picker").replaceChildren(...students.map(s=>el("option",{value:s.id},s.name+" · "+s.id)));
    $("student-picker").value=previewId;
    $("page-title").textContent=page;
    $("navigation").replaceChildren(...(view==="student"?studentPages:pages).map(([p,icon])=>el("button",{type:"button",class:p===page?"active":"",onclick:()=>navigate(p)},el("span",{class:"symbol","aria-hidden":"true"},icon),p)));
    const content=$("content"); content.replaceChildren();
    const routes={Overview:overview,Students:studentPage,Attendance:attendancePage,Schedule:schedulePage,Fees:feesPage,Progress:progressPage,Courses:coursesPage,Achievements:achievementPage,Reports:reportsPage,Academies:academyPage,Homework:homeworkPage,Messages:messagesPage,"Payment reviews":paymentReviewPage,"My overview":studentOverview,"My performance":studentPerformance,"My fees":studentFees};
    (routes[page]||overview)().forEach(n=>content.append(n));
    if(save)persist();
  }
  const currentPayments = () => payments.filter(p=>student(p.id) && (filter==="all" || student(p.id).academy===filter) && p.date.slice(0,7)===today.slice(0,7));
  const paid = (id,period=today.slice(0,7)) => payments.filter(p=>p.id===id && p.date.slice(0,7)===period).reduce((a,p)=>a+p.amount,0);
  const feeAt = (s,period) => {
    const history=(s.feeHistory||[]).filter(h=>h.month<=period).slice().sort((a,b)=>b.month.localeCompare(a.month));
    return history.length?history[0].amount:s.fee;
  };
  function overview() {
    const list=visible(), present=list.filter(s=>attendance[today]?.[s.id]?.mark==="Present").length;
    const received=currentPayments().reduce((a,p)=>a+p.amount,0);
    const pending=list.reduce((a,s)=>a+Math.max(0,s.fee-paid(s.id)),0);
    return [
      el("div",{class:"welcome"},el("div",{},el("span",{class:"eyebrow"},"ACADEMY OVERVIEW"),el("h2",{},"Your academy at a glance"),el("p",{},"Manage students, attendance, payments and achievements in one workspace.")),el("div",{class:"hero-logos"},Object.values(logos).map(src=>el("img",{src,alt:"Academy logo"})))),
      el("div",{class:"metrics"},[["Students",list.length,"Enrolled"],["Present today",present,"Attendance marks"],["Fees received",money(received),"This month"],["Fees due",money(pending),"This month"]].map(([label,value,sub])=>el("div",{class:"metric"},el("span",{},label),el("strong",{},value),el("small",{},sub)))),
      el("div",{class:"two-col"},card(el("div",{class:"card-head"},el("h3",{},"Academy enrollment")),Object.entries(names).filter(([k])=>filter==="all"||k===filter).map(([k,n])=>{
        const count=students.filter(s=>s.academy===k).length;
        return el("div",{class:"list-item"},el("div",{class:"row"},el("strong",{},n),el("span",{},count)),el("div",{class:"bar-track"},el("div",{class:"bar-fill",style:"width:"+(students.length?100*count/students.length:0)+"%"})));
      })),card(el("h3",{},"Quick actions"),el("div",{class:"list-item"},btn("Add student",()=>editStudent(),"primary")),el("div",{class:"list-item"},btn("Mark attendance",()=>navigate("Attendance"))),el("div",{class:"list-item"},btn("Record payment",()=>paymentForm())),el("div",{class:"list-item"},btn("View schedule",()=>navigate("Schedule")))))
    ];
  }
  function editStudent(existing) {
    const name=input(existing?.name||"","text",{required:true,maxlength:90});
    const id=input(existing?.id||"","text",{required:true,maxlength:24});
    const academy=select(Object.entries(names),existing?.academy || (filter==="all"?"dance":filter));
    const fee=input(existing?.fee ?? 1500,"number",{required:true,min:0,step:1});
    modal(existing?"Edit student":"Add student",[field("Full name",name),field("Student ID",id),field("Academy",academy),field("Monthly fee (₹)",fee)],()=>{
      const key=id.value.trim(), full=name.value.trim();
      if(!key||!full||students.some(s=>s.id===key && s!==existing)){toast("Enter a unique student ID and name.");return false;}
      if(existing){
        const old=existing.id;
        if(existing.fee!==Number(fee.value)){
          const current=today.slice(0,7);
          existing.feeHistory=(existing.feeHistory||[{month:"0000-01",amount:existing.fee}]).filter(h=>h.month!==current);
          existing.feeHistory.push({month:current,amount:Number(fee.value)});
        }
        if(old!==key){
          Object.values(attendance).forEach(records=>{if(records[old]){records[key]=records[old];delete records[old];}});
          payments.forEach(p=>{if(p.id===old)p.id=key;});
          achievements.forEach(a=>{if(a.id===old)a.id=key;});
          progress.forEach(p=>{if(p.id===old)p.id=key;});
          for(const rows of [homework,messages,paymentRequests])rows.forEach(r=>{if(r.id===old)r.id=key;});
          if(previewId===old)previewId=key;
        }
        Object.assign(existing,{id:key,name:full,academy:academy.value,fee:Number(fee.value)});
      } else students.push({id:key,name:full,academy:academy.value,fee:Number(fee.value)});
      render();toast("Student saved.");
    });
  }
  function removeStudent(s) {
    if(!confirm("Remove "+s.name+" and their local records?"))return;
    students.splice(students.indexOf(s),1);
    Object.values(attendance).forEach(r=>delete r[s.id]);
    for(const arr of [payments,achievements,progress,homework,messages,paymentRequests]) for(let i=arr.length-1;i>=0;i--)if(arr[i].id===s.id)arr.splice(i,1);
    render();toast("Student removed.");
  }
  function table(headers,rows) {
    if(!rows.length)return el("p",{class:"empty"},"No records to show.");
    return el("div",{class:"table-wrap"},el("table",{},el("thead",{},el("tr",{},headers.map(h=>el("th",{},h)))),el("tbody",{},rows.map(row=>el("tr",{},row.map(v=>el("td",{},v)))))));
  }
  function studentPage() {
    const q=input(search,"search",{placeholder:"Search name or ID","aria-label":"Search students"});
    const results=el("div");
    const draw=()=>{const list=visible().filter(s=>(s.name+" "+s.id).toLowerCase().includes(search.toLowerCase()));
      results.replaceChildren(table(["Student","ID","Academy","Monthly fee","Actions"],list.map(s=>[s.name,s.id,names[s.academy],money(s.fee),el("div",{class:"toolbar"},btn("Profile",()=>studentProfile(s),"link"),btn("Edit",()=>editStudent(s),"link"),btn("Remove",()=>removeStudent(s),"danger"))])));};
    q.oninput=()=>{search=q.value;draw();}; draw();
      return [head("Student list","Add students, edit IDs and set individual fees.",[btn("Import CSV",importStudents),btn("Excel",()=>exportStudents("excel")),btn("CSV",()=>exportStudents()),btn("Add student",()=>editStudent(),"primary")]),card(el("div",{class:"toolbar"},q),results)];
  }
  function saveCSV(filename,rows) {
    const csv="\uFEFF"+rows.map(r=>r.map(v=>'"'+String(v??"").replace(/"/g,'""')+'"').join(",")).join("\r\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
    const a=el("a",{href:url,download:filename});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function exportStudents(format="csv"){
    const rows=[["id","name","academy","fee"],...visible().map(s=>[s.id,s.name,s.academy,s.fee])];
    if(format==="excel")downloadWorkbook("academy-students.xlsx","Students",rows);
    else saveCSV("academy-students.csv",rows);
  }
  function parseCSV(text) {
    const rows=[];let row=[],v="",quoted=false;
    for(let i=0;i<text.length;i++){const c=text[i];
      if(c==='"'){if(quoted&&text[i+1]==='"'){v+='"';i++;}else quoted=!quoted;}
      else if(c===","&&!quoted){row.push(v);v="";}
      else if((c==="\n"||c==="\r")&&!quoted){if(c==="\r"&&text[i+1]==="\n")i++;row.push(v);if(row.some(Boolean))rows.push(row);row=[];v="";}
      else v+=c;
    }
    row.push(v);if(row.some(Boolean))rows.push(row);return rows;
  }
  function importStudents() {
    const f=el("input",{type:"file",accept:".csv,text/csv",required:true});
    modal("Import students",[el("p",{class:"muted"},"Use columns id, name, academy (dance or range), fee. Export the current list for a template."),field("CSV file",f)],()=>{
      if(!f.files[0])return false;
      f.files[0].text().then(text=>{
        const rows=parseCSV(text.replace(/^\uFEFF/,"")),header=(rows.shift()||[]).map(v=>v.trim().toLowerCase());
        if(!["id","name","academy","fee"].every(k=>header.includes(k))){toast("CSV needs id, name, academy and fee columns.");return;}
        let count=0;
        rows.forEach(r=>{const get=k=>(r[header.indexOf(k)]||"").trim(),id=get("id"),name=get("name"),academy=get("academy"),fee=Number(get("fee"));
          if(id&&name&&names[academy]&&Number.isFinite(fee)&&fee>=0&&!student(id)){students.push({id,name,academy,fee});count++;}});
        render();toast(count+" students imported.");if(count)exportStudents("excel");
      }).catch(()=>toast("Could not read the CSV file."));
    },"Import");
  }
  function changeMonth(delta) {
    const d=new Date(month+"-01T12:00:00");d.setMonth(d.getMonth()+delta);month=dateKey(d).slice(0,7);chosen=month+"-01";render();
  }
  function attendancePage() {
    const d=new Date(month+"-01T12:00:00"),year=d.getFullYear(),m=d.getMonth(),count=new Date(year,m+1,0).getDate();
    const cal=el("div",{class:"calendar"},["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(n=>el("span",{class:"day-name"},n)));
    for(let i=0;i<d.getDay();i++)cal.append(el("button",{class:"day",disabled:true},""));
    for(let i=1;i<=count;i++){
      const key=month+"-"+String(i).padStart(2,"0");
      cal.append(el("button",{type:"button",class:"day "+(key===chosen?"selected ":"")+(attendance[key]?"has":""),onclick:()=>{chosen=key;render();}},i));
    }
    const rows=visible().map(s=>{
      const record=attendance[chosen]?.[s.id]||{};
      const mark=select([["","Unmarked"],["Present","Present"],["Absent","Absent"],["Excused","Excused"]],record.mark||"");
      const note=input(record.note||"","text",{placeholder:"Coach note","aria-label":"Note for "+s.name});
      const save=()=>{attendance[chosen] ||= {};if(mark.value||note.value)attendance[chosen][s.id]={mark:mark.value,note:note.value};else delete attendance[chosen][s.id];persist();};
      mark.onchange=()=>{save();toast("Attendance saved.");};note.onchange=save;
      return el("div",{class:"attendance-row"},el("strong",{},s.name),mark,note);
    });
    return [head("Attendance calendar","Select a date to mark attendance and add notes.",[btn("Export CSV",()=>{
      const ids=new Set(visible().map(s=>s.id));const rows=[];
      Object.entries(attendance).forEach(([date,rs])=>Object.entries(rs).forEach(([id,r])=>{if(ids.has(id))rows.push([date,id,student(id)?.name,r.mark,r.note]);}));
      saveCSV("attendance.csv",[["Date","ID","Student","Mark","Note"],...rows]);
    })]),el("div",{class:"two-col"},card(el("div",{class:"card-head"},btn("‹",()=>changeMonth(-1)),el("h3",{},monthName(month)),btn("›",()=>changeMonth(1))),cal),card(el("h3",{},chosen),rows.length?rows:el("p",{class:"empty"},"No students.")))];
  }
  function paymentForm() {
    if(!visible().length){toast("Add a student first.");return;}
    const who=select(visible().map(s=>[s.id,s.name+" · "+s.id]),visible()[0].id);
    const amount=input(student(who.value).fee,"number",{required:true,min:1,step:1});
    who.onchange=()=>amount.value=student(who.value).fee;
    const method=select([["Cash","Cash"],["Online","Online"],["Bank transfer","Bank transfer"]],"Cash");
    const date=input(today,"date",{required:true});
    modal("Record payment",[field("Student",who),field("Amount (₹)",amount),field("Payment method",method),field("Date",date)],()=>{
      payments.push({id:who.value,amount:Number(amount.value),method:method.value,date:date.value});render();toast("Payment recorded.");
    });
  }
  function feesPage() {
    const list=visible(),ids=new Set(list.map(s=>s.id));
    const period=input(feeMonth,"month",{"aria-label":"Fee month"});
    period.onchange=()=>{if(period.value){feeMonth=period.value;render();}};
    const records=payments.filter(p=>ids.has(p.id)&&p.date.slice(0,7)===feeMonth);
    const paymentRows=()=>[["Date","ID","Student","Amount","Method"],...records.map(p=>[p.date,p.id,student(p.id)?.name,p.amount,p.method])];
    return [head("Fee records","Individual monthly fees and payment history.",[btn("Excel",()=>downloadWorkbook("payments-"+feeMonth+".xlsx","Payments",paymentRows())),btn("CSV",()=>saveCSV("payments-"+feeMonth+".csv",paymentRows())),btn("Record payment",paymentForm,"primary")]),
      card(el("div",{class:"card-head"},el("h3",{},"Monthly summary"),period),table(["Student","Fee","Paid","Due","Status"],list.map(s=>{
        const fee=feeAt(s,feeMonth),received=paid(s.id,feeMonth);
        return [s.name,money(fee),money(received),money(Math.max(0,fee-received)),pill(received>=fee?"Paid":received>0?"Part paid":"Pending",received>=fee?"":"gold")];
      }))),
      card(el("h3",{},"Payment history"),table(["Date","Student","Method","Amount","Receipt"],records.slice().reverse().map(p=>[p.date,student(p.id)?.name,p.method,money(p.amount),btn("Download",()=>receipt(p),"link")])))];
  }
  function downloadFile(name,content,type) {
    const url=URL.createObjectURL(new Blob([content],{type}));
    const a=el("a",{href:url,download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function receipt(p) {
    const s=student(p.id);
    downloadFile("receipt-"+p.id+"-"+p.date+".txt",["PAYMENT RECEIPT",names[s?.academy]||"Academy","Student: "+(s?.name||""),"ID: "+p.id,"Date: "+p.date,"Amount: "+money(p.amount),"Method: "+p.method].join("\n"),"text/plain;charset=utf-8");
  }
  function achievementForm() {
    if(!visible().length){toast("Add a student first.");return;}
    const who=select(visible().map(s=>[s.id,s.name]),visible()[0].id),title=input("","text",{required:true}),file=el("input",{type:"file",accept:"image/*,video/*",required:true});
    modal("Add achievement",[field("Student",who),field("Title",title),field("Photo or video",file)],()=>{
      if(!file.files[0]||!title.value.trim())return false;
      achievements.push({id:who.value,title:title.value.trim(),file:file.files[0],url:URL.createObjectURL(file.files[0]),video:file.files[0].type.startsWith("video/")});render();toast("Achievement added locally.");
    });
  }
  function achievementPage() {
    const ids=new Set(visible().map(s=>s.id)),list=achievements.filter(a=>ids.has(a.id));
    return [head("Achievements","Photos and videos added to student records.",[btn("Add achievement",achievementForm,"primary")]),list.length?el("div",{class:"gallery"},list.map(a=>el("article",{},a.video?el("video",{src:a.url,controls:true}):el("img",{src:a.url,alt:a.title}),el("div",{class:"caption"},el("strong",{},a.title),el("p",{class:"muted"},student(a.id)?.name))))):card(el("p",{class:"empty"},"No achievements added yet."))];
  }
  function academyPage() {
    return [head("Academies","View academy branding and add a payment QR image."),...Object.entries(names).filter(([k])=>filter==="all"||filter===k).map(([k,n])=>{
      const file=el("input",{type:"file",accept:"image/*"});
      file.onchange=()=>{if(file.files[0]){if(qr[k])URL.revokeObjectURL(qr[k]);qrFiles[k]=file.files[0];qr[k]=URL.createObjectURL(file.files[0]);render();toast("QR image saved locally.");}};
      return card(el("div",{class:"row"},el("h2",{},n),el("img",{src:logos[k],alt:n+" logo",style:"width:64px;height:64px;object-fit:contain;border-radius:10px"})),qr[k]?el("img",{class:"qr-preview",src:qr[k],alt:"Payment QR"}):el("p",{class:"muted"},"No payment QR uploaded."),field("Upload payment QR image",file));
    })];
  }
  function studentProfile(s) {
    const marks=Object.values(attendance).map(r=>r[s.id]?.mark).filter(Boolean);
    const present=marks.filter(m=>m==="Present").length;
    const entries=progress.filter(p=>p.id===s.id).slice().sort((a,b)=>b.date.localeCompare(a.date));
    modal(s.name,[
      el("p",{class:"muted"},s.id+" · "+names[s.academy]),
      el("div",{class:"profile-stats"},[["Attendance",marks.length?Math.round(100*present/marks.length)+"%":"—"],["Monthly fee",money(s.fee)],["Paid this month",money(paid(s.id))]].map(([k,v])=>el("div",{},el("small",{},k),el("strong",{},v)))),
      el("h3",{},"Progress notes"),
      ...(entries.length?entries.map(p=>el("div",{class:"list-item"},el("strong",{},p.topic),el("small",{},p.date),el("p",{},p.note))):[el("p",{class:"muted"},"No progress notes yet.")])
    ],()=>true,"Close");
  }
  function scheduleForm(existing) {
    const title=input(existing?.title||"","text",{required:true});
    const academy=select(Object.entries(names),existing?.academy||(filter==="all"?"dance":filter));
    const date=input(existing?.date||today,"date",{required:true});
    const time=input(existing?.time||"16:00","time",{required:true});
    const location=input(existing?.location||"");
    const note=el("textarea",{value:existing?.note||""});
    modal(existing?"Edit class":"Schedule a class",[field("Class name",title),field("Academy",academy),field("Date",date),field("Time",time),field("Location",location),field("Notes",note)],()=>{
      if(!title.value.trim())return false;
      const row={title:title.value.trim(),academy:academy.value,date:date.value,time:time.value,location:location.value.trim(),note:note.value.trim()};
      if(existing)Object.assign(existing,row);else schedules.push(row);
      render();toast("Class saved.");
    });
  }
  function schedulePage() {
    const rows=schedules.filter(s=>filter==="all"||s.academy===filter).slice().sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
    const group=(list,label)=>card(el("h3",{},label),list.length?list.map(s=>el("div",{class:"list-item schedule-item"},
      el("div",{},pill(names[s.academy]),el("strong",{},s.title),el("small",{},s.date+" · "+s.time+(s.location?" · "+s.location:"")),s.note?el("p",{class:"muted"},s.note):null),
      el("div",{class:"toolbar"},btn("Edit",()=>scheduleForm(s),"link"),btn("Remove",()=>{if(confirm("Remove this class?")){schedules.splice(schedules.indexOf(s),1);render();}},"danger")))):el("p",{class:"empty"},"No classes in this section."));
    return [head("Class schedule","Plan classes and keep track of upcoming sessions.",[btn("Add class",()=>scheduleForm(),"primary")]),group(rows.filter(s=>s.date>=today),"Upcoming classes"),group(rows.filter(s=>s.date<today).reverse(),"Past classes")];
  }
  function progressForm(existing) {
    const list=visible();if(!list.length){toast("Add a student first.");return;}
    const who=select(list.map(s=>[s.id,s.name]),existing?.id||list[0].id);
    const date=input(existing?.date||today,"date",{required:true});
    const topic=input(existing?.topic||"","text",{required:true});
    const note=el("textarea",{required:true});note.value=existing?.note||"";
    modal(existing?"Edit progress note":"Add progress note",[field("Student",who),field("Date",date),field("Topic",topic),field("Coach note",note)],()=>{
      if(!topic.value.trim()||!note.value.trim())return false;
      const row={id:who.value,date:date.value,topic:topic.value.trim(),note:note.value.trim()};
      if(existing)Object.assign(existing,row);else progress.push(row);
      render();toast("Progress note saved.");
    });
  }
  function progressPage() {
    const ids=new Set(visible().map(s=>s.id));
    const rows=progress.filter(p=>ids.has(p.id)).slice().sort((a,b)=>b.date.localeCompare(a.date));
    return [head("Student progress","Record coaching observations and milestones.",[btn("Add note",()=>progressForm(),"primary")]),
      card(rows.length?rows.map(p=>el("div",{class:"list-item schedule-item"},el("div",{},pill(student(p.id)?.name||p.id),el("strong",{},p.topic),el("small",{},p.date),el("p",{},p.note)),
        el("div",{class:"toolbar"},btn("Edit",()=>progressForm(p),"link"),btn("Remove",()=>{if(confirm("Remove this note?")){progress.splice(progress.indexOf(p),1);render();}},"danger")))):el("p",{class:"empty"},"No progress notes yet."))];
  }
  let reportMonth=today.slice(0,7);
  function reportsPage() {
    const period=input(reportMonth,"month",{"aria-label":"Report month"});
    period.onchange=()=>{if(period.value){reportMonth=period.value;render();}};
    const list=visible(),ids=new Set(list.map(s=>s.id));
    const rows=list.map(s=>{
      const marks=Object.entries(attendance).filter(([d])=>d.startsWith(reportMonth)).map(([,r])=>r[s.id]?.mark).filter(Boolean);
      const fee=feeAt(s,reportMonth);
      return [s.id,s.name,names[s.academy],marks.filter(m=>m==="Present").length,marks.filter(m=>m==="Absent").length,marks.filter(m=>m==="Excused").length,fee,paid(s.id,reportMonth),Math.max(0,fee-paid(s.id,reportMonth))];
    });
    const totals=rows.reduce((a,r)=>({present:a.present+r[3],absent:a.absent+r[4],received:a.received+r[7],due:a.due+r[8]}),{present:0,absent:0,received:0,due:0});
    const restoreInput=el("input",{type:"file",accept:".json,application/json"});
    restoreInput.onchange=()=>{if(restoreInput.files[0])restoreBackup(restoreInput.files[0]);};
    const reportRows=()=>[["ID","Student","Academy","Present","Absent","Excused","Fee","Paid","Due"],...rows];
    return [head("Reports","Review monthly attendance and fee totals.",[btn("CSV",()=>saveCSV("academy-report-"+reportMonth+".csv",reportRows())),btn("Download Excel",()=>downloadWorkbook("academy-report-"+reportMonth+".xlsx","Report",reportRows()),"primary")]),
      card(el("div",{class:"card-head"},el("h3",{},"Report period"),period),el("div",{class:"metrics"},[["Present",totals.present],["Absent",totals.absent],["Received",money(totals.received)],["Due",money(totals.due)]].map(([k,v])=>el("div",{class:"metric"},el("span",{},k),el("strong",{},v))))),
      card(table(["ID","Student","Academy","Present","Absent","Excused","Fee","Paid","Due"],rows.map(r=>r.map((v,i)=>i>=6?money(v):v)))),
      card(el("h3",{},"Local backup"),el("p",{class:"muted"},"Download all local records and uploaded media. Restoring a backup replaces this browser’s workspace."),el("div",{class:"toolbar"},btn("Download backup",exportBackup),field("Restore backup",restoreInput)))];
  }
  function dataURL(file) {
    return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});
  }
  function blobFromDataURL(value) {
    const [header,encoded]=value.split(","),type=(header.match(/^data:([^;]*)/)||[])[1]||"application/octet-stream";
    const raw=atob(encoded),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
    return new Blob([bytes],{type});
  }
  async function exportBackup() {
    try {
      const data=snapshot();
      data.achievements=await Promise.all(data.achievements.map(async a=>({...a,file:await dataURL(a.file)})));
      data.qrFiles=Object.fromEntries(await Promise.all(Object.entries(qrFiles).map(async ([k,f])=>[k,await dataURL(f)])));
      data.paymentRequests=await Promise.all(data.paymentRequests.map(async r=>({...r,file:r.file?await dataURL(r.file):null})));
      data.resources=await Promise.all(data.resources.map(async r=>({...r,file:r.file?await dataURL(r.file):null})));
      data.homework=await Promise.all(data.homework.map(async h=>({...h,submissionFile:h.submissionFile?await dataURL(h.submissionFile):null})));
      downloadFile("academy-backup-"+today+".json",JSON.stringify(data),"application/json");
      toast("Backup downloaded.");
    } catch (_) {toast("Backup could not be created.");}
  }
  async function restoreBackup(file) {
    try {
      const data=JSON.parse(await file.text());
      if(!Array.isArray(data.students)||!Array.isArray(data.payments)||!data.attendance||!Array.isArray(data.schedules)||!Array.isArray(data.progress))throw Error("Invalid backup");
      data.achievements=(data.achievements||[]).map(a=>({...a,file:blobFromDataURL(a.file)}));
      data.qrFiles=Object.fromEntries(Object.entries(data.qrFiles||{}).map(([k,v])=>[k,blobFromDataURL(v)]));
      data.paymentRequests=(data.paymentRequests||[]).map(r=>({...r,file:r.file?blobFromDataURL(r.file):null}));
      data.resources=(data.resources||[]).map(r=>({...r,file:r.file?blobFromDataURL(r.file):null}));
      data.homework=(data.homework||[]).map(h=>({...h,submissionFile:h.submissionFile?blobFromDataURL(h.submissionFile):null}));
      if(!confirm("Replace all records in this browser with this backup?"))return;
      Object.values(qr).forEach(URL.revokeObjectURL);
      Object.keys(qr).forEach(k=>delete qr[k]);Object.keys(qrFiles).forEach(k=>delete qrFiles[k]);
      restore(data);render();toast("Backup restored.");
    } catch (_) {toast("Could not read this workspace backup.");}
  }
  const previewStudent = () => student(previewId);
  const emptyStudent = () => [card(el("p",{class:"empty"},"Add a student in the owner workspace first."))];
  function studentOverview() {
    const s=previewStudent();if(!s)return emptyStudent();
    const marks=Object.values(attendance).map(r=>r[s.id]?.mark).filter(Boolean);
    const rate=marks.length?Math.round(100*marks.filter(m=>m==="Present").length/marks.length)+"%":"—";
    const tasks=homework.filter(h=>h.id===s.id&&!h.submission).length;
    const due=Math.max(0,s.fee-paid(s.id));
    return [
      el("div",{class:"welcome student-hero"},el("span",{class:"eyebrow"},"STUDENT PREVIEW"),el("h2",{},"Hello, "+s.name),el("p",{},names[s.academy]+" · "+s.id)),
      el("div",{class:"metrics"},[["Attendance",rate],["Fees due",money(due)],["Homework due",tasks],["Messages",messages.filter(m=>m.id===s.id&&m.from==="owner").length]].map(([k,v])=>el("div",{class:"metric"},el("span",{},k),el("strong",{},v)))),
      card(el("h3",{},"Quick links"),el("div",{class:"toolbar"},btn("Performance",()=>navigate("My performance")),btn("Pay fees",()=>navigate("My fees"),"primary"),btn("Homework",()=>navigate("Homework")),btn("Messages",()=>navigate("Messages"))))
    ];
  }
  function studentPerformance() {
    const s=previewStudent();if(!s)return emptyStudent();
    const marks=Object.entries(attendance).filter(([,r])=>r[s.id]?.mark).sort(([a],[b])=>b.localeCompare(a));
    const notes=progress.filter(p=>p.id===s.id).slice().sort((a,b)=>b.date.localeCompare(a.date));
    const present=marks.filter(([,r])=>r[s.id].mark==="Present").length;
    return [head("My performance","Your attendance and coach feedback."),
      el("div",{class:"metrics"},[["Present",present],["Marked days",marks.length],["Attendance",marks.length?Math.round(present*100/marks.length)+"%":"—"],["Progress notes",notes.length]].map(([k,v])=>el("div",{class:"metric"},el("span",{},k),el("strong",{},v)))),
      card(el("h3",{},"Coach feedback"),notes.length?notes.map(p=>el("div",{class:"list-item"},el("strong",{},p.topic),el("small",{},p.date),el("p",{},p.note))):el("p",{class:"empty"},"No feedback yet.")),
      studentCalendar(s),
      card(el("h3",{},"Attendance history"),table(["Date","Mark","Coach note"],marks.map(([date,r])=>[date,pill(r[s.id].mark,r[s.id].mark==="Absent"?"red":""),r[s.id].note||"—"]))),
      card(el("h3",{},"Achievements"),achievements.filter(a=>a.id===s.id).length?el("div",{class:"gallery"},achievements.filter(a=>a.id===s.id).map(achievementCard)):el("p",{class:"empty"},"No achievements yet."))];
  }
  function studentCalendar(s) {
    const first=new Date(studentMonth+"-01T12:00:00"),year=first.getFullYear(),m=first.getMonth();
    const move=delta=>{const d=new Date(first);d.setMonth(d.getMonth()+delta);studentMonth=dateKey(d).slice(0,7);studentDay=studentMonth+"-01";render();};
    const cal=el("div",{class:"calendar"},["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(n=>el("span",{class:"day-name"},n)));
    for(let i=0;i<first.getDay();i++)cal.append(el("button",{class:"day",disabled:true},""));
    for(let i=1;i<=new Date(year,m+1,0).getDate();i++){
      const key=studentMonth+"-"+String(i).padStart(2,"0"),mark=attendance[key]?.[s.id]?.mark||"";
      cal.append(el("button",{type:"button",class:"day "+(key===studentDay?"selected ":"")+(mark==="Present"?"present":mark==="Absent"?"absent":mark==="Excused"?"excused":""),title:key+" · "+(mark||"Unmarked"),onclick:()=>{studentDay=key;render();}},i));
    }
    const record=attendance[studentDay]?.[s.id];
    return card(el("div",{class:"card-head"},btn("‹",()=>move(-1)),el("h3",{},monthName(studentMonth)),btn("›",()=>move(1))),cal,
      el("div",{class:"list-item"},el("strong",{},studentDay),el("small",{},record?.mark||"Unmarked"),el("p",{},record?.note||"No coach note.")));
  }
  function achievementCard(a) {
    return el("article",{},a.video?el("video",{src:a.url,controls:true}):el("img",{src:a.url,alt:a.title}),el("div",{class:"caption"},el("strong",{},a.title),el("p",{class:"muted"},student(a.id)?.name)));
  }
  function submitPayment(s) {
    const amount=input(Math.max(0,s.fee-paid(s.id))||s.fee,"number",{required:true,min:1,step:1});
    const method=select([["QR","QR payment"],["Cash","Cash"]],"QR");
    const date=input(today,"date",{required:true});
    const reference=input("","text",{placeholder:"Transaction reference or cash note",required:true});
    const file=el("input",{type:"file",accept:"image/*,application/pdf"});
    modal("Submit payment for review",[field("Amount (₹)",amount),field("Method",method),field("Payment date",date),field("Reference or note",reference),field("Receipt image or PDF (optional)",file)],()=>{
      if(!reference.value.trim())return false;
      paymentRequests.push({id:s.id,amount:Number(amount.value),method:method.value,date:date.value,reference:reference.value.trim(),status:"Pending",file:file.files[0]||null});
      render();toast("Payment submitted for owner review.");
    },"Submit");
  }
  function studentFees() {
    const s=previewStudent();if(!s)return emptyStudent();
    const due=Math.max(0,s.fee-paid(s.id)),requests=paymentRequests.filter(r=>r.id===s.id).slice().reverse();
    const history=payments.filter(p=>p.id===s.id).slice().reverse();
    return [head("My fees","View your monthly balance and submit a payment for review."),
      el("div",{class:"metrics"},[["Monthly fee",money(s.fee)],["Paid",money(paid(s.id))],["Due",money(due)],["In review",requests.filter(r=>r.status==="Pending").length]].map(([k,v])=>el("div",{class:"metric"},el("span",{},k),el("strong",{},v)))),
      card(el("h3",{},"Payment options"),qr[s.academy]?el("div",{class:"qr-block"},el("img",{src:qr[s.academy],alt:"Academy payment QR"}),el("p",{},"Use the academy QR with your payment app, then submit the reference below.")):el("p",{class:"muted"},"No payment QR has been added. Ask the academy for payment details."),
        el("div",{class:"toolbar"},btn("Submit payment details",()=>submitPayment(s),"primary")),el("p",{class:"muted"},"Cash payments can also be submitted for the owner to confirm.")),
      card(el("h3",{},"Submitted payments"),table(["Date","Method","Amount","Status"],requests.map(r=>[r.date,r.method,money(r.amount),pill(r.status,r.status==="Pending"?"gold":r.status==="Rejected"?"red":"")]))),
      card(el("h3",{},"Confirmed payments"),table(["Date","Method","Amount","Receipt"],history.map(p=>[p.date,p.method,money(p.amount),btn("Download",()=>receipt(p),"link")])))];
  }
  function paymentReviewPage() {
    const rows=paymentRequests.filter(r=>filter==="all"||student(r.id)?.academy===filter).slice().reverse();
    function approve(r) {
      if(r.status!=="Pending"||!student(r.id))return;
      if(!confirm("Confirm you received "+money(r.amount)+" from "+student(r.id).name+"?"))return;
      payments.push({id:r.id,amount:r.amount,method:r.method==="QR"?"Online":r.method,date:r.date});
      r.status="Approved";render();toast("Payment recorded.");
    }
    function proof(r) {
      const url=URL.createObjectURL(r.file),a=el("a",{href:url,download:r.file.name||"payment-receipt"});
      document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }
    return [head("Payment reviews","Confirm student submissions after checking the payment."),
      card(rows.length?rows.map(r=>el("div",{class:"list-item schedule-item"},el("div",{},pill(r.status,r.status==="Pending"?"gold":r.status==="Rejected"?"red":""),el("strong",{},student(r.id)?.name||r.id),el("small",{},r.date+" · "+r.method+" · "+money(r.amount)),el("p",{},r.reference)),
        el("div",{class:"toolbar"},r.file?btn("Download proof",()=>proof(r),"link"):null,r.status==="Pending"?btn("Approve",()=>approve(r),"primary"):null,r.status==="Pending"?btn("Reject",()=>{r.status="Rejected";render();toast("Submission rejected.");},"danger"):null))):el("p",{class:"empty"},"No payment submissions yet."))];
  }
  function homeworkForm(existing) {
    const list=visible();if(!list.length){toast("Add a student first.");return;}
    const who=select(existing?[[existing.id,student(existing.id)?.name||existing.id]]:[["all","All displayed students"],...list.map(s=>[s.id,s.name])],existing?.id||"all");
    const title=input(existing?.title||"","text",{required:true});
    const details=el("textarea",{required:true});details.value=existing?.details||"";
    const due=input(existing?.due||today,"date",{required:true});
    modal(existing?"Edit homework":"Assign homework",[field("Student",who),field("Title",title),field("Instructions",details),field("Due date",due)],()=>{
      if(!title.value.trim()||!details.value.trim())return false;
      const item={title:title.value.trim(),details:details.value.trim(),due:due.value};
      if(existing)Object.assign(existing,item);
      else for(const s of who.value==="all"?list:[student(who.value)])homework.push({...item,id:s.id,submission:""});
      render();toast("Homework saved.");
    });
  }
  function submitHomework(h) {
    const answer=el("textarea",{required:true,placeholder:"Write your response"});answer.value=h.submission||"";
    const file=el("input",{type:"file",accept:"image/*,video/*,application/pdf"});
    modal("Submit homework",[el("p",{class:"muted"},h.title),field("Your response",answer),field("Photo, video or PDF (optional)",file)],()=>{
      if(!answer.value.trim())return false;
      h.submission=answer.value.trim();h.review="";h.reviewed=false;h.submittedAt=today;
      if(file.files[0]){h.submissionFile=file.files[0];h.submissionName=file.files[0].name;}
      render();toast("Homework submitted.");
    },"Submit");
  }
  function reviewHomework(h) {
    const feedback=el("textarea",{required:true,placeholder:"Add feedback"});feedback.value=h.review||"";
    modal("Review homework",[el("p",{class:"muted"},h.title+" · "+(student(h.id)?.name||h.id)),el("p",{},h.submission),...(h.submissionFile?[mediaView(h.submissionFile,h.submissionName)]:[]),field("Coach feedback",feedback)],()=>{
      if(!feedback.value.trim())return false;
      h.review=feedback.value.trim();h.reviewed=true;render();toast("Feedback saved.");
    });
  }
  function homeworkPage() {
    if(view==="student"&&!previewStudent())return emptyStudent();
    const rows=homework.filter(h=>view==="student"?h.id===previewId:(filter==="all"||student(h.id)?.academy===filter)).slice().sort((a,b)=>a.due.localeCompare(b.due));
    const actions=view==="owner"?[btn("Assign homework",()=>homeworkForm(),"primary")]:[];
    return [head("Homework",view==="student"?"View assignments, submit responses and read feedback.":"Assign work and review student submissions.",actions),
      ...(rows.length?rows.map(h=>card(el("div",{class:"assignment"},
        el("div",{class:"row"},pill(h.reviewed?"Reviewed":h.submission?"Submitted":"To do",h.reviewed?"":h.submission?"blue":"gold"),el("small",{},"Due "+h.due)),
        el("h3",{},h.title),view==="owner"?el("small",{},student(h.id)?.name||h.id):null,el("p",{},h.details),
        h.submission?el("div",{class:"list-item"},el("strong",{},"Student response"),el("p",{},h.submission),h.submissionFile?mediaView(h.submissionFile,h.submissionName):null):null,
        h.review?el("div",{class:"list-item"},el("strong",{},"Coach feedback"),el("p",{},h.review)):null,
        el("div",{class:"toolbar"},view==="student"?btn(h.submission?"Update response":"Submit response",()=>submitHomework(h),"primary"):null,
          view==="owner"&&h.submission?btn("Review",()=>reviewHomework(h),"primary"):null,
          view==="owner"?btn("Edit",()=>homeworkForm(h),"link"):null,
          view==="owner"?btn("Remove",()=>{if(confirm("Remove this assignment?")){homework.splice(homework.indexOf(h),1);render();}},"danger"):null)))):[card(el("p",{class:"empty"},"No homework assignments yet."))])];
  }
  function messagesPage() {
    const list=visible();
    if(view==="student")threadId=previewId;
    else if(!list.some(s=>s.id===threadId))threadId=list[0]?.id||"";
    const s=student(threadId);
    if(!s)return view==="student"?emptyStudent():[card(el("p",{class:"empty"},"Add a student to start a conversation."))];
    const picker=select(list.map(x=>[x.id,x.name+" · "+x.id]),threadId);
    picker.onchange=()=>{threadId=picker.value;render();};
    const thread=el("div",{class:"thread"});
    const rows=messages.filter(m=>m.id===s.id);
    rows.forEach(m=>thread.append(el("div",{class:"bubble "+m.from},el("strong",{},m.from==="owner"?"Academy":"Student"),el("div",{},m.text),el("small",{},new Date(m.date).toLocaleString("en-IN")))));
    if(!rows.length)thread.append(el("p",{class:"empty"},"No messages yet."));
    const draftKey=view+":"+s.id;
    const text=el("textarea",{placeholder:"Write a message","aria-label":"Message"});text.value=drafts[draftKey]||"";
    text.oninput=()=>drafts[draftKey]=text.value;
    const send=()=>{if(!text.value.trim())return;messages.push({id:s.id,from:view==="owner"?"owner":"student",text:text.value.trim(),date:new Date().toISOString()});delete drafts[draftKey];render();};
    return [head("Messages",view==="owner"?"Conversations with students.":"Your conversation with the academy."),
      card(view==="owner"?field("Conversation",picker):el("h3",{},"Academy conversation"),thread,el("div",{class:"compose"},text,btn("Send",send,"primary")))];
  }
  function mediaView(file,name) {
    const url=URL.createObjectURL(file);mediaURLs.push(url);
    if(file.type.startsWith("video/"))return el("video",{class:"resource-media",src:url,controls:true,preload:"metadata"});
    if(file.type.startsWith("image/"))return el("img",{class:"resource-media",src:url,alt:name||"Uploaded image"});
    return el("a",{class:"link",href:url,download:name||file.name||"document"},"Download document");
  }
  function courseForm(existing) {
    const title=input(existing?.title||"","text",{required:true});
    const academy=select(Object.entries(names),existing?.academy||(filter==="all"?"dance":filter));
    const description=el("textarea",{required:true});description.value=existing?.description||"";
    const file=el("input",{type:"file",accept:"image/*,video/*,application/pdf",required:!existing});
    modal(existing?"Edit course resource":"Add course resource",[field("Title",title),field("Academy",academy),field("Description",description),field(existing?"Replace media (optional)":"Photo, video or PDF",file)],()=>{
      if(!title.value.trim()||!description.value.trim()||(!existing&&!file.files[0]))return false;
      const row={title:title.value.trim(),academy:academy.value,description:description.value.trim()};
      if(file.files[0]){row.file=file.files[0];row.filename=file.files[0].name;}
      if(existing)Object.assign(existing,row);else resources.push(row);
      render();toast("Course resource saved.");
    });
  }
  function coursesPage() {
    const s=previewStudent();
    if(view==="student"&&!s)return emptyStudent();
    const academy=view==="student"?s.academy:filter;
    const rows=resources.filter(r=>academy==="all"||r.academy===academy);
    return [head("Course library","Photos, videos and documents for each academy.",view==="owner"?[btn("Add resource",()=>courseForm(),"primary")]:[]),
      ...(rows.length?rows.map(r=>card(el("div",{class:"assignment"},pill(names[r.academy]),el("h3",{},r.title),el("p",{},r.description),r.file?mediaView(r.file,r.filename):null,
        view==="owner"?el("div",{class:"toolbar"},btn("Edit",()=>courseForm(r),"link"),btn("Remove",()=>{if(confirm("Remove this resource?")){resources.splice(resources.indexOf(r),1);render();}},"danger")):null))):[card(el("p",{class:"empty"},"No course resources have been added yet."))])];
  }
  openWorkspace();
})();

