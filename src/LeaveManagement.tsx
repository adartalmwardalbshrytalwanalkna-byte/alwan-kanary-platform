import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './lib/supabase'
import './LeaveManagement.css'

type Props = { mode: 'admin' | 'employee' }
const leaveTypes: Record<string,string> = { special:'إجازة خاصة', sick:'إجازة مرضية', groom:'إجازة عريس', umrah_hajj:'إجازة عمرة أو حج' }
const roleLabels: Record<string,string> = { direct_manager:'المسؤول المباشر', department_manager:'مدير الإدارة / من ينوبه', timekeeper:'مراقب الوقت', hr_manager:'مدير الموارد البشرية', general_manager:'مدير عام الإدارة المختصة' }
const categoryLabels: Record<string,string> = { worker:'عمالة', supervisor:'مشرف', administrative:'إداري' }
const stageLabel = (key:string) => roleLabels[key] || key
const esc = (v:any) => String(v ?? '—').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!))
const dateLabel = (v:string) => v ? new Date(v+'T00:00:00').toLocaleDateString('ar') : '—'

export default function LeaveManagement({ mode }: Props) {
  const [user,setUser] = useState<any>(null)
  const [employee,setEmployee] = useState<any>(null)
  const [managerName,setManagerName] = useState('')
  const [employees,setEmployees] = useState<any[]>([])
  const [userRoles,setUserRoles] = useState<string[]>([])
  const [departments,setDepartments] = useState<any[]>([])
  const [requests,setRequests] = useState<any[]>([])
  const [approvals,setApprovals] = useState<any[]>([])
  const [notifications,setNotifications] = useState<any[]>([])
  const [roster,setRoster] = useState<any[]>([])
  const [tab,setTab] = useState(mode==='admin'?'approvals':'request')
  const [loading,setLoading] = useState(false)
  const [notice,setNotice] = useState('')
  const [email,setEmail] = useState('')
  const [password,setPassword] = useState('')
  const [signingIn,setSigningIn] = useState(false)
  const [signature,setSignature] = useState('')
  const [decisionNotes,setDecisionNotes] = useState<Record<string,string>>({})
  const [form,setForm] = useState({leave_type:'special',start_date:'',end_date:'',reason:'',substitute_name:'',substitute_signature:'',substitute_employee_no:''})
  const [profileForm,setProfileForm] = useState({employee_id:'',employee_category:'worker',section_name:'',shift_name:'',direct_manager_id:''})
  const [accessForm,setAccessForm] = useState({email:'',employee_id:'',role_key:'employee',department_id:''})
  const [shiftForm,setShiftForm] = useState({work_date:new Date().toISOString().slice(0,10),shift_name:'الأولى',employee_id:'',attendance_status:'scheduled'})
  const [rosterDate,setRosterDate] = useState(new Date().toISOString().slice(0,10))
  const [rosterShift,setRosterShift] = useState('all')
  const [categoryFilter,setCategoryFilter] = useState('all')

  const loadEmployee = useCallback(async (currentUser:any) => {
    if (!supabase || !currentUser) return
    const {data,error} = await supabase.from('hr_employee_access').select('employee_id,hr_employees!inner(id,employee_no,full_name,job_title,employee_category,section_name,shift_name,department_id,direct_manager_id,hr_departments(name))').eq('user_id',currentUser.id).eq('role_key','employee').eq('is_active',true).maybeSingle()
    if (error) { setNotice('تعذر تحميل ملف الموظف: '+error.message); return }
    const employeeRecord:any=Array.isArray(data?.hr_employees)?data.hr_employees[0]:data?.hr_employees
    const employeeId=data?.employee_id
    if (!employeeRecord || !employeeId) { setNotice('هذا الحساب غير مربوط بملف موظف. يرجى مراجعة الموارد البشرية.'); return }
    if(Array.isArray(employeeRecord.hr_departments)) employeeRecord.hr_departments=employeeRecord.hr_departments[0]||null
    setEmployee(employeeRecord)
    if(employeeRecord.direct_manager_id){const {data:manager}=await supabase.from('hr_employees').select('full_name').eq('id',employeeRecord.direct_manager_id).maybeSingle();setManagerName(manager?.full_name||'')}else setManagerName('')
    const {data:own,error:ownError} = await supabase.from('hr_leave_requests').select('id,leave_type,start_date,end_date,reason,status,decision_notes,created_at,final_approved_at,substitute_name,substitute_employee_no,substitute_signature').eq('employee_id',employeeId).order('created_at',{ascending:false})
    if (!ownError) setRequests(own||[])
    const {data:notes}=await supabase.from('hr_notifications').select('id,title,body,created_at,read_at,request_id').order('created_at',{ascending:false}).limit(50)
    setNotifications(notes||[])
  },[])

  const loadAdmin = useCallback(async () => {
    if (!supabase) return
    setLoading(true); setNotice('')
    const [e,d,r,a,n] = await Promise.all([
      supabase.from('hr_employees').select('id,employee_no,full_name,job_title,employee_category,section_name,shift_name,direct_manager_id,department_id,employment_status,hr_departments(name)').order('full_name').limit(1000),
      supabase.from('hr_departments').select('id,name').eq('is_active',true).order('name'),
      supabase.from('hr_leave_requests').select('id,employee_id,leave_type,start_date,end_date,reason,status,decision_notes,created_at,final_approved_at,employee_category,section_name,shift_name,job_title_snapshot,substitute_name,substitute_employee_no,substitute_signature,hr_employees!inner(id,employee_no,full_name,job_title,department_id,hr_departments(name))').order('created_at',{ascending:false}).limit(1000),
      supabase.from('hr_leave_approvals').select('id,request_id,stage_key,stage_order,approver_user_id,status,comments,signature_name,signed_at,is_delegate').order('stage_order'),
      supabase.from('hr_notifications').select('id,title,body,created_at,read_at,request_id').order('created_at',{ascending:false}).limit(50)
    ])
    const err=[e.error,d.error,r.error,a.error,n.error].find(Boolean)
    if(err) setNotice('تعذر تحميل بيانات الإجازات: '+err.message)
    setEmployees((e.data||[]).map((x:any)=>({...x,hr_departments:Array.isArray(x.hr_departments)?x.hr_departments[0]:x.hr_departments}))); setDepartments(d.data||[]); setRequests((r.data||[]).map((x:any)=>({...x,hr_employees:Array.isArray(x.hr_employees)?{...x.hr_employees[0],hr_departments:Array.isArray(x.hr_employees[0]?.hr_departments)?x.hr_employees[0].hr_departments[0]:x.hr_employees[0]?.hr_departments}:x.hr_employees}))); setApprovals(a.data||[]); setNotifications(n.data||[])
    const {data:currentUser}=await supabase.auth.getUser()
    if(currentUser.user){const {data:roleRows}=await supabase.from('hr_employee_access').select('role_key').eq('user_id',currentUser.user.id).eq('is_active',true);setUserRoles((roleRows||[]).map(x=>x.role_key))}
    setLoading(false)
  },[])

  const loadRoster = useCallback(async () => {
    if(!supabase) return
    const {data,error}=await supabase.from('hr_daily_shift_roster').select('*').eq('work_date',rosterDate).order('shift_name').order('employee_category').order('full_name')
    if(error) setNotice('تعذر تحميل مطابقة الورديات: '+error.message)
    else setRoster(data||[])
  },[rosterDate])

  useEffect(() => {
    if(!supabase) return
    let active=true
    supabase.auth.getSession().then(async ({data})=>{
      if(!active)return
      const current=data.session?.user||null
      setUser(current)
      if(mode==='employee' && current) await loadEmployee(current)
      if(mode==='admin' && current) await loadAdmin()
    })
    const {data:listener}=supabase.auth.onAuthStateChange((_event,session)=>{
      setUser(session?.user||null)
      if(session?.user){if(mode==='employee')void loadEmployee(session.user);else void loadAdmin()}
    })
    return ()=>{active=false;listener.subscription.unsubscribe()}
  },[mode,loadAdmin,loadEmployee])

  useEffect(()=>{
    if(mode==='admin' && tab==='shifts') void loadRoster()
  },[mode,tab,loadRoster])

  useEffect(()=>{
    if(!supabase||!user)return
    const client=supabase
    const channel=client.channel('hr-leave-notifications-'+user.id)
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'hr_notifications',filter:'user_id=eq.'+user.id},payload=>{
        setNotifications(old=>[payload.new as any,...old].slice(0,50))
        if('Notification' in window && Notification.permission==='granted') new Notification((payload.new as any).title,{body:(payload.new as any).body})
        if(mode==='admin') void loadAdmin()
      }).subscribe()
    return ()=>{void client.removeChannel(channel)}
  },[user,mode,loadAdmin])

  const isPlatformAdmin=user?.app_metadata?.role==='admin'
  const canMatchShifts=isPlatformAdmin||userRoles.some(role=>['timekeeper','shift_matcher','department_manager','department_manager_delegate','general_manager','general_manager_delegate','hr_manager'].includes(role))

  const myApprovals=useMemo(()=>{
    const pendingByRequest=new Map<string,number>()
    approvals.filter(a=>a.status==='pending').forEach(a=>pendingByRequest.set(a.request_id,Math.min(pendingByRequest.get(a.request_id)??999,a.stage_order)))
    return approvals.filter(a=>a.status==='pending' && a.stage_order===pendingByRequest.get(a.request_id))
  },[approvals])

  async function signIn(e:React.FormEvent) {
    e.preventDefault(); if(!supabase)return
    setSigningIn(true);setNotice('')
    const {data,error}=await supabase.auth.signInWithPassword({email:email.trim(),password})
    setSigningIn(false)
    if(error){setNotice('تعذر تسجيل الدخول: '+error.message);return}
    setUser(data.user); if(mode==='employee') await loadEmployee(data.user); else await loadAdmin()
  }

  async function submitLeave(e:React.FormEvent) {
    e.preventDefault(); if(!supabase||!employee)return
    if(form.end_date<form.start_date){setNotice('تاريخ النهاية لا يمكن أن يسبق تاريخ البداية.');return}
    if(!form.substitute_name.trim()||!form.substitute_signature.trim()){setNotice('اسم البديل وتوقيعه إلزاميان.');return}
    if(employee.employee_category==='administrative'&&!form.substitute_employee_no.trim()){setNotice('يجب إدخال الكود الوظيفي للبديل للإداريين.');return}
    setLoading(true);setNotice('')
    const {data,error}=await supabase.rpc('hr_create_leave_request',{p_leave_type:form.leave_type,p_start_date:form.start_date,p_end_date:form.end_date,p_reason:form.reason.trim(),p_substitute_name:form.substitute_name.trim(),p_substitute_signature:form.substitute_signature.trim(),p_substitute_employee_no:form.substitute_employee_no.trim()||null})
    setLoading(false)
    if(error){setNotice('لم يتم إرسال الطلب: '+error.message);return}
    setNotice('تم إرسال طلب الإجازة رقم '+String(data).slice(0,8)+'، وأُرسل إشعار إلى المسؤول المباشر.')
    setForm({leave_type:'special',start_date:'',end_date:'',reason:'',substitute_name:'',substitute_signature:'',substitute_employee_no:''})
    await supabase.functions.invoke('send-hr-leave-push',{body:{request_id:data}})
    await loadEmployee(user)
  }

  async function decide(approval:any,decision:'approved'|'rejected') {
    if(!supabase||!signature.trim()){setNotice('اكتب اسم المعتمد في خانة التوقيع الإلكتروني أولاً.');return}
    const {error}=await supabase.from('hr_leave_approvals').update({status:decision,signature_name:signature.trim(),signed_at:new Date().toISOString(),comments:decisionNotes[approval.id]?.trim()||null}).eq('id',approval.id)
    if(error){setNotice('تعذر حفظ الاعتماد: '+error.message);return}
    if(user) await supabase.from('hr_notifications').update({read_at:new Date().toISOString()}).eq('request_id',approval.request_id).eq('user_id',user.id).is('read_at',null)
    await supabase.functions.invoke('send-hr-leave-push',{body:{request_id:approval.request_id}})
    setSignature('');setNotice(decision==='approved'?'تم تسجيل الاعتماد الإلكتروني.':'تم رفض الطلب وتوثيق القرار.')
    await loadAdmin()
  }

  async function assignAccess(e:React.FormEvent) {
    e.preventDefault(); if(!supabase)return
    const {error}=await supabase.rpc('hr_admin_assign_access_by_email',{p_user_email:accessForm.email,p_employee_id:accessForm.employee_id||null,p_role_key:accessForm.role_key,p_department_id:accessForm.department_id||null})
    setNotice(error?'تعذر ربط الصلاحية: '+error.message:'تم ربط الحساب بالصلاحية بنجاح.')
  }

  async function saveProfile(e:React.FormEvent) {
    e.preventDefault();if(!supabase||!profileForm.employee_id)return
    const {error}=await supabase.from('hr_employees').update({employee_category:profileForm.employee_category,section_name:profileForm.section_name||null,shift_name:profileForm.shift_name||null,direct_manager_id:profileForm.direct_manager_id||null}).eq('id',profileForm.employee_id)
    setNotice(error?'تعذر حفظ الملف الوظيفي: '+error.message:'تم تحديث تصنيف الموظف والوردية والمسؤول المباشر.')
    if(!error) await loadAdmin()
  }

  async function addShift(e:React.FormEvent) {
    e.preventDefault();if(!supabase||!shiftForm.employee_id)return
    const emp=employees.find(x=>x.id===shiftForm.employee_id)
    const {error}=await supabase.from('hr_shift_assignments').upsert({employee_id:emp.id,work_date:shiftForm.work_date,shift_name:shiftForm.shift_name,employee_category:emp.employee_category||'worker',duty_title:emp.job_title,attendance_status:shiftForm.attendance_status,substitute_employee_id:null},{onConflict:'employee_id,work_date'})
    setNotice(error?'تعذر حفظ المطابقة: '+error.message:'تمت إضافة الموظف إلى كشف الوردية.')
    if(!error){setRosterDate(shiftForm.work_date);await loadRoster()}
  }

  async function printLeave(request:any) {
    if(!supabase)return
    const {data:signs}=await supabase.from('hr_leave_approvals').select('stage_key,status,signature_name,signed_at,comments').eq('request_id',request.id).order('stage_order')
    const person=request.hr_employees||{}
    const html='<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>إجازة '+esc(person.full_name)+'</title><style>body{font-family:Tahoma,Arial;margin:22px;color:#222;line-height:1.8}header{text-align:center;border-bottom:3px solid #c9152b;padding-bottom:12px}h1,h2{color:#a51227}.grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}.grid p{border:1px solid #ddd;padding:8px;margin:0}table{width:100%;border-collapse:collapse;margin-top:18px}td,th{border:1px solid #bbb;padding:8px;text-align:right}.sign{margin-top:36px;display:grid;grid-template-columns:1fr 1fr;gap:18px}@media print{body{margin:12mm}}</style><body><header><h1>شركة ألوان الكناري للصناعات الغذائية</h1><h2>إدارة الموارد البشرية — نموذج إجازة معتمد</h2><p>رقم الطلب: '+esc(request.id)+'</p></header><div class="grid"><p><b>كود الموظف:</b> '+esc(person.employee_no)+'</p><p><b>الاسم:</b> '+esc(person.full_name)+'</p><p><b>الإدارة:</b> '+esc(person.hr_departments?.name)+'</p><p><b>القسم:</b> '+esc(request.section_name)+'</p><p><b>الوردية:</b> '+esc(request.shift_name)+'</p><p><b>الوظيفة:</b> '+esc(request.job_title_snapshot||person.job_title)+'</p><p><b>نوع الإجازة:</b> '+esc(leaveTypes[request.leave_type])+'</p><p><b>الفترة:</b> '+dateLabel(request.start_date)+' — '+dateLabel(request.end_date)+'</p><p><b>البديل:</b> '+esc(request.substitute_name)+' ('+esc(request.substitute_employee_no||'')+')</p><p><b>توقيع البديل:</b> '+esc(request.substitute_signature)+'</p><p><b>الحالة:</b> '+esc(request.status==='approved'?'معتمدة نهائياً':request.status==='rejected'?'مرفوضة':'قيد الاعتماد')+'</p><p><b>السبب:</b> '+esc(request.reason)+'</p></div><table><thead><tr><th>جهة الاعتماد</th><th>الحالة</th><th>اسم المعتمد/التوقيع</th><th>التاريخ</th><th>ملاحظات</th></tr></thead><tbody>'+(signs||[]).map(s=>'<tr><td>'+esc(stageLabel(s.stage_key))+'</td><td>'+esc(s.status==='approved'?'معتمد':s.status==='rejected'?'مرفوض':'بانتظار الاعتماد')+'</td><td>'+esc(s.signature_name)+'</td><td>'+esc(s.signed_at?new Date(s.signed_at).toLocaleString('ar'):'—')+'</td><td>'+esc(s.comments)+'</td></tr>').join('')+'</tbody></table><div class="sign"><p>توقيع الموظف: __________________</p><p>ختم الموارد البشرية: __________________</p></div><script>window.onload=()=>window.print()</script></body></html>'
    const w=window.open('','_blank');if(!w){setNotice('اسمح بالنوافذ المنبثقة لطباعة الإجازة.');return}
    w.document.write(html);w.document.close()
  }

  async function enablePush() {
    if(!supabase||!user||!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window)){setNotice('هذا المتصفح لا يدعم إشعارات الويب الفورية. استخدم Chrome على Android.');return}
    const permission=await Notification.requestPermission()
    if(permission!=='granted'){setNotice('لم تسمح بالإشعارات. فعّلها من إعدادات المتصفح.');return}
    try{
      const registration=await navigator.serviceWorker.register('/sw.js')
      const existing=await registration.pushManager.getSubscription()
      const subscription=existing||await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:Uint8Array.from(atob('BJfr+eWGMnygsiin1UC2SrUDDs9VFUdksSqJhAIpk/6aOyRkK2J/ZeVb6/1YjI70IoWE99vGMRIFbCAFTYC9d7w='),c=>c.charCodeAt(0))})
      const json=subscription.toJSON()
      const {error}=await supabase.from('hr_push_subscriptions').upsert({user_id:user.id,endpoint:json.endpoint,p256dh:json.keys?.p256dh,auth:json.keys?.auth,updated_at:new Date().toISOString()},{onConflict:'endpoint'})
      if(error)throw error
      setNotice('تم تفعيل الإشعارات العاجلة لهذا الجهاز. ستصل التنبيهات حتى عند إغلاق صفحة المنصة ما دام المتصفح يسمح بإشعارات الخلفية.')
    }catch(error){setNotice('تعذر تفعيل الإشعارات: '+(error instanceof Error?error.message:'خطأ غير معروف'))}
  }

  async function markRead(id:string) {
    if(!supabase)return
    await supabase.from('hr_notifications').update({read_at:new Date().toISOString()}).eq('id',id)
    setNotifications(old=>old.map(n=>n.id===id?{...n,read_at:new Date().toISOString()}:n))
  }

  if(!supabase) return <section className="leave-page" dir="rtl"><p>تعذر الاتصال بقاعدة البيانات.</p></section>
  const client=supabase

  if(!user) return <main className="leave-page" dir="rtl"><section className="leave-login"><h1>{mode==='employee'?'بوابة موظفي شركة ألوان الكناري':'بوابة اعتماد الإجازات — شركة ألوان الكناري'}</h1><p>{mode==='employee'?'تسجيل الدخول لتقديم طلب إجازة ومتابعة الاعتمادات.':'تسجيل الدخول لمراجعة طلبات الإجازة ومطابقة الدوام بحسب صلاحيتك.'}</p><form onSubmit={signIn}><label>البريد الإلكتروني<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required /></label><label>كلمة المرور<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required /></label><button disabled={signingIn}>{signingIn?'جارٍ الدخول...':mode==='employee'?'دخول الموظف':'دخول المعتمد'}</button></form>{notice&&<p className="leave-notice">{notice}</p>}</section></main>

  return <main className="leave-page" dir="rtl">
    <header className="leave-header"><div><span>شركة ألوان الكناري للصناعات الغذائية</span><h1>{mode==='admin'?'إدارة الإجازات والبدلاء ومطابقة الدوام':'بوابة الموظف — طلب الإجازة'}</h1><p>{mode==='admin'?'مسارات اعتماد إلكترونية ومطابقة الورديات':'الخدمات الذاتية للموظفين'}</p></div><div className="leave-header-actions">{notifications.filter(n=>!n.read_at).length>0&&<span className="leave-unread">إشعارات غير مقروءة: {notifications.filter(n=>!n.read_at).length}</span>}{user&&<button className="leave-quiet" onClick={()=>void enablePush()}>تفعيل الإشعارات العاجلة</button>}{user&&<button className="leave-quiet" onClick={async()=>{await client.auth.signOut();setUser(null);setEmployee(null)}}>تسجيل الخروج</button>}</div></header>
    {notice&&<div className="leave-notice" role="status">{notice}<button onClick={()=>setNotice('')}>إخفاء</button></div>}
    {mode==='admin'?<>
      <nav className="leave-tabs"><button className={tab==='approvals'?'active':''} onClick={()=>setTab('approvals')}>اعتماداتي ({myApprovals.length})</button><button className={tab==='requests'?'active':''} onClick={()=>setTab('requests')}>كل طلبات الإجازة</button>{canMatchShifts&&<button className={tab==='shifts'?'active':''} onClick={()=>setTab('shifts')}>مطابقة الورديات</button>}{isPlatformAdmin&&<button className={tab==='access'?'active':''} onClick={()=>setTab('access')}>الصلاحيات والموظفون</button>}<button className="leave-quiet" onClick={()=>void loadAdmin()}>تحديث</button></nav>
      {tab==='approvals'&&<section className="leave-card"><h2>شاشة الاعتمادات</h2><p>لا يظهر للمعتمد إلا الدور الذي حلّ موعده في التسلسل الوظيفي.</p>{myApprovals.map(a=>{const req=requests.find(r=>r.id===a.request_id);if(!req)return null;const p=req.hr_employees||{};return <article className="leave-request-card" key={a.id}><div className="leave-card-top"><div><b>{p.full_name} — {p.employee_no}</b><small>{p.hr_departments?.name||'—'} · {req.section_name||'—'} · {req.shift_name||'—'}</small></div><span className="leave-pending">{stageLabel(a.stage_key)}</span></div><div className="leave-facts"><span>{leaveTypes[req.leave_type]}</span><span>{dateLabel(req.start_date)} إلى {dateLabel(req.end_date)}</span><span>{categoryLabels[req.employee_category]}</span><span>البديل: {req.substitute_name}</span></div><label>ملاحظات الاعتماد<textarea rows={2} value={decisionNotes[a.id]||''} onChange={e=>setDecisionNotes(old=>({...old,[a.id]:e.target.value}))}/></label><label>التوقيع الإلكتروني للمعتمد<input value={signature} onChange={e=>setSignature(e.target.value)} placeholder="اكتب الاسم الكامل للمعتمد"/></label><div className="leave-actions"><button onClick={()=>void decide(a,'approved')}>اعتماد وتوقيع</button><button className="leave-danger" onClick={()=>void decide(a,'rejected')}>رفض الطلب</button></div></article>})}{!myApprovals.length&&<p className="leave-empty">{loading?'جارٍ التحميل...':'لا توجد طلبات بانتظار اعتمادك حالياً.'}</p>}</section>}
      {tab==='requests'&&<section className="leave-card"><h2>سجل طلبات الإجازة</h2><div className="leave-table-wrap"><table><thead><tr><th>الموظف</th><th>الكود</th><th>الإدارة</th><th>نوع الإجازة</th><th>الفترة</th><th>الحالة</th><th>الإجراء</th></tr></thead><tbody>{requests.map(r=><tr key={r.id}><td>{r.hr_employees?.full_name}</td><td>{r.hr_employees?.employee_no}</td><td>{r.hr_employees?.hr_departments?.name||'—'}</td><td>{leaveTypes[r.leave_type]}</td><td>{dateLabel(r.start_date)} — {dateLabel(r.end_date)}</td><td>{r.status==='approved'?'معتمدة':r.status==='rejected'?'مرفوضة':'قيد الاعتماد'}</td><td>{r.status==='approved'?<button className="leave-quiet" onClick={()=>void printLeave(r)}>طباعة الإجازة المعتمدة</button>:'بانتظار اكتمال الاعتمادات'}</td></tr>)}{!requests.length&&<tr><td colSpan={7}>لا توجد طلبات مسجلة.</td></tr>}</tbody></table></div></section>}
      {tab==='shifts'&&<section className="leave-card"><h2>مطابقة الورديات والدوام</h2><form className="leave-inline-form" onSubmit={addShift}><label>الموظف<select required value={shiftForm.employee_id} onChange={e=>setShiftForm({...shiftForm,employee_id:e.target.value})}><option value="">اختر الموظف</option>{employees.map(e=><option key={e.id} value={e.id}>{e.employee_no} — {e.full_name} ({categoryLabels[e.employee_category]||'عمالة'})</option>)}</select></label><label>تاريخ الدوام<input type="date" required value={shiftForm.work_date} onChange={e=>setShiftForm({...shiftForm,work_date:e.target.value})}/></label><label>الوردية<select value={shiftForm.shift_name} onChange={e=>setShiftForm({...shiftForm,shift_name:e.target.value})}><option>الأولى</option><option>الثانية</option><option>الثالثة</option><option>نهاري</option><option>ليلي</option></select></label><label>الحالة<select value={shiftForm.attendance_status} onChange={e=>setShiftForm({...shiftForm,attendance_status:e.target.value})}><option value="scheduled">مجدول</option><option value="present">حاضر</option><option value="absent">غائب</option><option value="late">متأخر</option><option value="replaced">تم توفير بديل</option></select></label><button>إضافة إلى الكشف</button></form><div className="leave-filters"><label>تاريخ الكشف<input type="date" value={rosterDate} onChange={e=>setRosterDate(e.target.value)}/></label><label>الوردية<select value={rosterShift} onChange={e=>setRosterShift(e.target.value)}><option value="all">كل الورديات</option><option>الأولى</option><option>الثانية</option><option>الثالثة</option><option>نهاري</option><option>ليلي</option></select></label><label>الفئة<select value={categoryFilter} onChange={e=>setCategoryFilter(e.target.value)}><option value="all">كل الفئات</option><option value="worker">عمالة</option><option value="supervisor">مشرفون</option><option value="administrative">إداريون</option></select></label><button className="leave-quiet" onClick={()=>void loadRoster()}>مطابقة / تحديث</button><button className="leave-quiet" onClick={()=>window.print()}>طباعة الكشف</button></div><div className="leave-table-wrap"><table><thead><tr><th>الكود</th><th>الموظف</th><th>الإدارة / القسم</th><th>الوظيفة</th><th>الوردية</th><th>الفئة</th><th>الدوام</th><th>إجازة معتمدة</th></tr></thead><tbody>{roster.filter(r=>(rosterShift==='all'||r.shift_name===rosterShift)&&(categoryFilter==='all'||r.employee_category===categoryFilter)).map(r=><tr key={r.assignment_id}><td>{r.employee_no}</td><td>{r.full_name}</td><td>{r.department_name||'—'} / {r.section_name||'—'}</td><td>{r.duty_title}</td><td>{r.shift_name}</td><td>{categoryLabels[r.employee_category]}</td><td>{({scheduled:'مجدول',present:'حاضر',absent:'غائب',late:'متأخر',on_leave:'إجازة',replaced:'بديل'} as any)[r.attendance_status]}</td><td>{r.on_approved_leave?'نعم':'لا'}</td></tr>)}{!roster.length&&<tr><td colSpan={8}>لا توجد مطابقة مسجلة لهذا اليوم. أضف الموظفين إلى كشف الوردية.</td></tr>}</tbody></table></div></section>}
      {tab==='access'&&<section className="leave-card"><h2>تهيئة بيانات الموظفين والصلاحيات</h2><p>يجب إنشاء حساب لكل معتمد/موظف في نظام المصادقة أولاً، ثم ربط بريده هنا. لا تُنشأ كلمات المرور من هذه الشاشة.</p><form className="leave-inline-form" onSubmit={saveProfile}><label>الموظف<select required value={profileForm.employee_id} onChange={e=>{const x=employees.find(v=>v.id===e.target.value);setProfileForm({employee_id:e.target.value,employee_category:x?.employee_category||'worker',section_name:x?.section_name||'',shift_name:x?.shift_name||'',direct_manager_id:x?.direct_manager_id||''})}}><option value="">اختر الموظف</option>{employees.map(e=><option key={e.id} value={e.id}>{e.employee_no} — {e.full_name}</option>)}</select></label><label>الفئة الوظيفية<select value={profileForm.employee_category} onChange={e=>setProfileForm({...profileForm,employee_category:e.target.value})}><option value="worker">عمالة</option><option value="supervisor">مشرف</option><option value="administrative">إداري</option></select></label><label>القسم<input value={profileForm.section_name} onChange={e=>setProfileForm({...profileForm,section_name:e.target.value})}/></label><label>الوردية<input value={profileForm.shift_name} onChange={e=>setProfileForm({...profileForm,shift_name:e.target.value})} placeholder="الأولى / الثانية"/></label><label>المسؤول المباشر<select value={profileForm.direct_manager_id} onChange={e=>setProfileForm({...profileForm,direct_manager_id:e.target.value})}><option value="">اختر المسؤول المباشر</option>{employees.filter(e=>e.id!==profileForm.employee_id).map(e=><option key={e.id} value={e.id}>{e.full_name}</option>)}</select></label><button>حفظ الملف الوظيفي</button></form><form className="leave-inline-form access-form" onSubmit={assignAccess}><label>بريد الحساب المسجل<input type="email" required value={accessForm.email} onChange={e=>setAccessForm({...accessForm,email:e.target.value})}/></label><label>الموظف المرتبط (للموظف/المسؤول المباشر)<select value={accessForm.employee_id} onChange={e=>setAccessForm({...accessForm,employee_id:e.target.value})}><option value="">بدون ملف موظف</option>{employees.map(e=><option key={e.id} value={e.id}>{e.employee_no} — {e.full_name}</option>)}</select></label><label>الصلاحية<select value={accessForm.role_key} onChange={e=>setAccessForm({...accessForm,role_key:e.target.value})}><option value="employee">موظف — طلب إجازة</option><option value="direct_manager">مسؤول مباشر</option><option value="department_manager">مدير الإدارة</option><option value="department_manager_delegate">من ينوب مدير الإدارة</option><option value="timekeeper">مراقب وقت</option><option value="shift_matcher">مطابق دوام / ورديات</option><option value="hr_manager">مدير الموارد البشرية</option><option value="general_manager">مدير عام الإدارة المختصة</option><option value="general_manager_delegate">من ينوب مدير عام الإدارة</option></select></label><label>الإدارة (للتقييد الإداري)<select value={accessForm.department_id} onChange={e=>setAccessForm({...accessForm,department_id:e.target.value})}><option value="">كل الإدارات</option>{departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label><button>ربط الصلاحية</button></form><div className="leave-table-wrap"><table><thead><tr><th>الموظف</th><th>الكود</th><th>الفئة</th><th>الإدارة</th><th>المسؤول المباشر</th></tr></thead><tbody>{employees.map(e=><tr key={e.id}><td>{e.full_name}</td><td>{e.employee_no}</td><td>{categoryLabels[e.employee_category]||'عمالة'}</td><td>{e.hr_departments?.name||'—'}</td><td>{employees.find(m=>m.id===e.direct_manager_id)?.full_name||'—'}</td></tr>)}</tbody></table></div></section>}
    </>:<>
      {!employee?<section className="leave-card"><h2>لم يتم ربط ملف الموظف</h2><p>بعد تسجيل الدخول، يجب أن يربط مسؤول الموارد البشرية حسابك برقمك الوظيفي.</p></section>:<><div className="leave-employee-summary"><div><small>كود الموظف</small><b>{employee.employee_no}</b></div><div><small>الاسم الكامل</small><b>{employee.full_name}</b></div><div><small>الإدارة / القسم</small><b>{employee.hr_departments?.name||'—'} / {employee.section_name||'—'}</b></div><div><small>المسؤول المباشر</small><b>{managerName||'لم يحدد بعد'}</b></div><div><small>الوردية</small><b>{employee.shift_name||'—'}</b></div><div><small>الوظيفة</small><b>{employee.job_title}</b></div></div><nav className="leave-tabs"><button className={tab==='request'?'active':''} onClick={()=>setTab('request')}>طلب إجازة</button><button className={tab==='history'?'active':''} onClick={()=>setTab('history')}>طلباتي السابقة</button></nav>{tab==='request'?<section className="leave-card"><h2>تقديم طلب إجازة</h2><form className="leave-form" onSubmit={submitLeave}><label>نوع الإجازة<select value={form.leave_type} onChange={e=>setForm({...form,leave_type:e.target.value})}>{Object.entries(leaveTypes).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label>تاريخ بداية الإجازة<input type="date" required value={form.start_date} onChange={e=>setForm({...form,start_date:e.target.value})}/></label><label>تاريخ نهاية الإجازة<input type="date" required min={form.start_date} value={form.end_date} onChange={e=>setForm({...form,end_date:e.target.value})}/></label><label className="full">سبب / ملاحظات الإجازة<textarea rows={3} value={form.reason} onChange={e=>setForm({...form,reason:e.target.value})}/></label><div className="leave-substitute"><h3>بيانات الموظف البديل</h3><label>اسم البديل<input required value={form.substitute_name} onChange={e=>setForm({...form,substitute_name:e.target.value})}/></label>{employee.employee_category==='administrative'&&<label>الكود الوظيفي للبديل<input required value={form.substitute_employee_no} onChange={e=>setForm({...form,substitute_employee_no:e.target.value})}/></label>}<label>توقيع البديل (كتابة الاسم الكامل)<input required value={form.substitute_signature} onChange={e=>setForm({...form,substitute_signature:e.target.value})}/></label></div><p className="leave-help">الفئة: {categoryLabels[employee.employee_category]||'عمالة'} — سيُرسل الطلب تلقائياً لمسار الاعتماد المعتمد لفئتك الوظيفية.</p><button disabled={loading}>{loading?'جارٍ إرسال الطلب...':'إرسال طلب الإجازة'}</button></form></section>:<section className="leave-card"><h2>سجل طلباتي</h2><div className="leave-table-wrap"><table><thead><tr><th>الطلب</th><th>النوع</th><th>الفترة</th><th>الحالة</th><th>تاريخ الطلب</th></tr></thead><tbody>{requests.map(r=><tr key={r.id}><td>{r.id.slice(0,8)}</td><td>{leaveTypes[r.leave_type]}</td><td>{dateLabel(r.start_date)} — {dateLabel(r.end_date)}</td><td>{r.status==='approved'?'معتمدة':r.status==='rejected'?'مرفوضة':'قيد الاعتماد'}</td><td>{new Date(r.created_at).toLocaleDateString('ar')}</td></tr>)}{!requests.length&&<tr><td colSpan={5}>لا توجد طلبات سابقة.</td></tr>}</tbody></table></div></section>}</>}
    </>}
    <section className="leave-card leave-notifications"><h2>الإشعارات الفورية</h2>{notifications.slice(0,8).map(n=><article key={n.id} className={n.read_at?'':'unread'}><div><b>{n.title}</b><p>{n.body}</p><small>{new Date(n.created_at).toLocaleString('ar')}</small></div>{!n.read_at&&<button className="leave-quiet" onClick={()=>void markRead(n.id)}>تمت القراءة</button>}</article>)}{!notifications.length&&<p className="leave-empty">لا توجد إشعارات حالياً.</p>}</section>
    <footer className="leave-footer">شركة ألوان الكناري للصناعات الغذائية — نظام إدارة الإجازات والدوام</footer>
  </main>
}
