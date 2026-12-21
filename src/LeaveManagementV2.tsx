import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from './lib/supabase'
import './LeaveManagement.css'

type Props = { mode: 'admin' | 'employee' }
type DirectoryRow = { id:string; user_id:string; display_name:string; employee_code:string|null; role_key:string; department_label:string|null; shift_label:string|null; is_active:boolean }
type ApprovalRow = { id:string; request_id:string; stage_key:string; stage_order:number; approver_user_id:string; status:string; comments:string|null; signature_name:string|null; signed_at:string|null; is_delegate:boolean }
type RequestRow = { id:string; submitted_by:string|null; employee_full_name:string; employee_no_snapshot:string; department_name_snapshot:string|null; job_title_snapshot:string|null; employee_category:string; section_name:string|null; shift_name:string|null; leave_type:string; start_date:string; end_date:string; reason:string|null; status:string; substitute_name:string; substitute_employee_no:string|null; substitute_signature:string; archived_at:string|null; is_extension:boolean; created_at:string; return_status:string; return_confirmed_at:string|null }
const leaveTypes:Record<string,string>={special:'إجازة خاصة',sick:'إجازة مرضية',groom:'إجازة عريس',umrah_hajj:'إجازة عمرة أو حج'}
const stageLabels:Record<string,string>={direct_manager:'المسؤول المباشر',department_manager:'مدير الإدارة / من ينوبه',general_manager:'مدير عام الإدارة / من ينوبه',timekeeper:'مراقب الدوام',hr_manager:'مدير الموارد البشرية / من ينوبه'}
const roleLabels:Record<string,string>={direct_manager:'مسؤول مباشر',supervisor:'مشرف إدارة',supervisor_delegate:'نائب مشرف إدارة',department_manager:'مدير إدارة',department_manager_delegate:'نائب مدير إدارة',general_manager:'مدير عام الإدارة',general_manager_delegate:'نائب مدير عام الإدارة',timekeeper:'مراقب دوام',shift_matcher:'مطابق دوام الوردية',hr_manager:'مدير الموارد البشرية',hr_manager_delegate:'نائب مدير الموارد البشرية'}
const categoryLabels:Record<string,string>={worker:'عمالة',supervisor:'مشرف',administrative:'إداري'}
const employeeDisplayTitle=(employeeNo:string|null|undefined,jobTitle:string|null|undefined)=>String(employeeNo||'').trim()==='1016'?'موظف إداري مفوض':(jobTitle||'')
const dateLabel=(v:string)=>v?new Date(v+'T00:00:00').toLocaleDateString('ar'): '—'
const VAPID_PUBLIC_KEY='BJfr-eWGMnygsiin1UC2SrUDDs9VFUdksSqJhAIpk_6aOyRkK2J_ZeVb6_1YjI70IoWE99vGMRIFbCAFTYC9d7w'
const urlBase64ToUint8Array=(value:string)=>{const padding='='.repeat((4-value.length%4)%4);const raw=atob((value+padding).replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from([...raw].map(c=>c.charCodeAt(0)))}
const esc=(v:any)=>String(v??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!))
const nextRole=(stage:string,category:string,order:number)=>stage==='direct_manager'?(category==='administrative'?['department_manager','department_manager_delegate']:['general_manager','general_manager_delegate']):stage==='department_manager'||(stage==='general_manager'&&order===2)?['timekeeper']:stage==='timekeeper'?(category==='administrative'?['general_manager','general_manager_delegate']:['hr_manager','hr_manager_delegate']):[]
const nextStageLabel=(stage:string,category:string,order:number)=>stage==='direct_manager'?(category==='administrative'?'اختيار مدير الإدارة أو من ينوبه':'اختيار مدير عام الإدارة أو من ينوبه'):stage==='department_manager'||(stage==='general_manager'&&order===2)?'اختيار مراقب الدوام':stage==='timekeeper'?(category==='administrative'?'اختيار المدير العام أو من ينوبه للاعتماد النهائي':'اختيار مدير الموارد البشرية أو من ينوبه للاعتماد النهائي'):'اعتماد نهائي'

export default function LeaveManagementV2({mode}:Props){
  const [user,setUser]=useState<any>(null)
  const [email,setEmail]=useState('')
  const [password,setPassword]=useState('')
  const [busy,setBusy]=useState(false)
  const [notice,setNotice]=useState('')
  const [tab,setTab]=useState(mode==='admin'?'approvals':'request')
  const [directory,setDirectory]=useState<DirectoryRow[]>([])
  const [approvals,setApprovals]=useState<ApprovalRow[]>([])
  const [requests,setRequests]=useState<RequestRow[]>([])
  const [archivedRequests,setArchivedRequests]=useState<RequestRow[]>([])
  const [notifications,setNotifications]=useState<any[]>([])
  const [signatures,setSignatures]=useState<Record<string,string>>({})
  const [comments,setComments]=useState<Record<string,string>>({})
  const [nextUsers,setNextUsers]=useState<Record<string,string>>({})
  const [directoryForm,setDirectoryForm]=useState({email:'',display_name:'',employee_code:'',role_key:'direct_manager',department_label:'',shift_label:''})
  const [employeeIdentity,setEmployeeIdentity]=useState<any>(null)
  const [identityCode,setIdentityCode]=useState('')
  const [identityName,setIdentityName]=useState('')
  const [pushEnabled,setPushEnabled]=useState(false)
  const [rosterImportBusy,setRosterImportBusy]=useState(false)
  const [form,setForm]=useState({employee_full_name:'',employee_no:'',department_name:'',job_title:'',employee_category:'worker',section_name:'',shift_name:'',leave_type:'special',start_date:'',end_date:'',reason:'',substitute_name:'',substitute_employee_no:'',substitute_signature:'',direct_manager_user_id:'',parent_request_id:''})

  const loadEmployeeIdentity=useCallback(async(current:any)=>{
    if(!supabase||mode!=='employee'||!current)return
    const {data}=await supabase.rpc('hr_get_my_leave_employee')
    if(data){setEmployeeIdentity(data);setForm(old=>({...old,employee_full_name:data.full_name,employee_no:data.employee_no,department_name:data.department_label||'',job_title:employeeDisplayTitle(data.employee_no,data.job_title),employee_category:data.employee_category||'worker',section_name:data.section_name||'',shift_name:data.shift_name||'',direct_manager_user_id:data.direct_manager_user_id||''}))}
    else setEmployeeIdentity(null)
  },[mode])

  const loadDirectory=useCallback(async()=>{
    if(!supabase)return
    const {data,error}=await supabase.from('hr_leave_approver_directory').select('id,user_id,display_name,employee_code,role_key,department_label,shift_label,is_active').eq('is_active',true).order('display_name')
    if(error)setNotice('تعذر تحميل دليل المعتمدين: '+error.message)
    else setDirectory((data||[]) as DirectoryRow[])
  },[])

  const loadData=useCallback(async(current:any)=>{
    if(!supabase||!current)return
    setBusy(true)
    const [d,a,n,h]=await Promise.all([
      supabase.from('hr_leave_approver_directory').select('id,user_id,display_name,employee_code,role_key,department_label,shift_label,is_active').eq('is_active',true).order('display_name'),
      supabase.from('hr_leave_approvals').select('id,request_id,stage_key,stage_order,approver_user_id,status,comments,signature_name,signed_at,is_delegate').eq('approver_user_id',current.id).eq('status','pending').order('stage_order'),
      supabase.from('hr_notifications').select('id,title,body,created_at,read_at,request_id').eq('user_id',current.id).order('created_at',{ascending:false}).limit(30),
      supabase.from('hr_leave_requests').select('id,submitted_by,employee_full_name,employee_no_snapshot,department_name_snapshot,job_title_snapshot,employee_category,section_name,shift_name,leave_type,start_date,end_date,reason,status,substitute_name,substitute_employee_no,substitute_signature,archived_at,is_extension,created_at,return_status,return_confirmed_at').eq('submitted_by',current.id).order('created_at',{ascending:false}).limit(100)
    ])
    if(d.error)setNotice('تعذر تحميل دليل المعتمدين: '+d.error.message)
    if(a.error)setNotice('تعذر تحميل الاعتمادات: '+a.error.message)
    setDirectory((d.data||[]) as DirectoryRow[])
    setApprovals((a.data||[]) as ApprovalRow[])
    setNotifications(n.data||[])
    setRequests((h.data||[]) as RequestRow[])
    if(current.app_metadata?.role==='admin'){
      const {data:archiveRows,error:archiveError}=await supabase.from('hr_leave_requests').select('id,submitted_by,employee_full_name,employee_no_snapshot,department_name_snapshot,job_title_snapshot,employee_category,section_name,shift_name,leave_type,start_date,end_date,reason,status,substitute_name,substitute_employee_no,substitute_signature,archived_at,is_extension,created_at,return_status,return_confirmed_at').not('archived_at','is',null).order('archived_at',{ascending:false}).limit(500)
      if(archiveError)setNotice('تعذر تحميل الأرشيف: '+archiveError.message)
      setArchivedRequests((archiveRows||[]) as RequestRow[])
    }else setArchivedRequests([])
    setBusy(false)
  },[])

  const loadRequestsForApprovals=useCallback(async(ids:string[])=>{
    if(!supabase||!ids.length)return []
    const {data,error}=await supabase.from('hr_leave_requests').select('id,submitted_by,employee_full_name,employee_no_snapshot,department_name_snapshot,job_title_snapshot,employee_category,section_name,shift_name,leave_type,start_date,end_date,reason,status,substitute_name,substitute_employee_no,substitute_signature,archived_at,is_extension,created_at,return_status,return_confirmed_at').in('id',ids)
    if(error){setNotice('تعذر تحميل تفاصيل الطلبات: '+error.message);return []}
    return (data||[]) as RequestRow[]
  },[])

  const [assignedRequests,setAssignedRequests]=useState<RequestRow[]>([])
  useEffect(()=>{
    if(!supabase)return
    let alive=true
    supabase.auth.getSession().then(async({data})=>{
      if(!alive)return
      const current=data.session?.user||null
      setUser(current)
      if(current){await loadData(current);await loadEmployeeIdentity(current)}
    })
    const {data:listener}=supabase.auth.onAuthStateChange((_event,session)=>{
      const current=session?.user||null
      setUser(current)
      if(current){void loadData(current);void loadEmployeeIdentity(current)}
    })
    return()=>{alive=false;listener.subscription.unsubscribe()}
  },[loadData,loadEmployeeIdentity])

  useEffect(()=>{
    if(!user)return
    void loadRequestsForApprovals(approvals.map(a=>a.request_id)).then(setAssignedRequests)
  },[user,mode,approvals,loadRequestsForApprovals])

  useEffect(()=>{
    if(!supabase||!user)return
    const client=supabase
    const channel=client.channel('leave-workflow-'+user.id)
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'hr_notifications',filter:'user_id=eq.'+user.id},payload=>{
        setNotifications(old=>[payload.new as any,...old].slice(0,30))
        if('Notification'in window&&Notification.permission==='granted')new Notification((payload.new as any).title,{body:(payload.new as any).body})
        void loadData(user)
      }).subscribe()
    return()=>{void client.removeChannel(channel)}
  },[user,loadData])

  const isAdmin=user?.app_metadata?.role==='admin'
  const unread=notifications.filter(n=>!n.read_at).length
  const approvedRequests=useMemo(()=>requests.filter(r=>r.status==='approved'),[requests])

  async function verifyEmployee(e:React.FormEvent){
    e.preventDefault();if(!supabase||!user)return
    setBusy(true);setNotice('')
    const {data,error}=await supabase.rpc('hr_link_my_leave_employee',{p_employee_no:identityCode.trim(),p_full_name:identityName.trim()})
    setBusy(false)
    if(error){setNotice('تعذر التحقق من بيانات الموظف: '+error.message);return}
    setEmployeeIdentity(data);setForm(old=>({...old,employee_full_name:data.full_name,employee_no:data.employee_no,job_title:employeeDisplayTitle(data.employee_no,data.job_title)}))
    setNotice('تم التحقق من صفة الموظف وربط الحساب الوظيفي بنجاح.')
  }

  async function enablePush(){
    if(!supabase||!user)return
    if(!('Notification'in window)||!('serviceWorker'in navigator)||!('PushManager'in window)){
      setNotice('هذا المتصفح لا يدعم الإشعارات الفورية. استخدم متصفحاً حديثاً وثبّت المنصة على الشاشة الرئيسية إن لزم.')
      return
    }
    try{
      const permission=await Notification.requestPermission()
      if(permission!=='granted'){setNotice('لم يتم منح إذن الإشعارات لهذا الجهاز.');return}
      const registration=await navigator.serviceWorker.register('/sw.js')
      const ready=await navigator.serviceWorker.ready
      let subscription=await ready.pushManager.getSubscription()
      if(!subscription)subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:urlBase64ToUint8Array(VAPID_PUBLIC_KEY)})
      const json=subscription.toJSON()
      if(!json.endpoint||!json.keys?.p256dh||!json.keys?.auth)throw new Error('تعذر قراءة بيانات اشتراك الإشعارات')
      const {error}=await supabase.from('hr_push_subscriptions').upsert({user_id:user.id,endpoint:json.endpoint,p256dh:json.keys.p256dh,auth:json.keys.auth},{onConflict:'user_id,endpoint'})
      if(error)throw error
      setPushEnabled(true);setNotice('تم تفعيل الإشعارات الفورية على هذا الجهاز بنجاح.')
    }catch(error:any){setNotice('تعذر تفعيل إشعارات هذا الجهاز: '+(error?.message||'خطأ غير معروف'))}
  }

  async function dispatchPush(requestId:string){
    if(!supabase)return 'لا يوجد اتصال بقاعدة البيانات'
    const {error}=await supabase.functions.invoke('send-hr-leave-push',{body:{request_id:requestId}})
    return error?.message||''
  }

  async function importRosterFile(e:React.ChangeEvent<HTMLInputElement>){
    const file=e.target.files?.[0];if(!file||!supabase)return
    setRosterImportBusy(true);setNotice('')
    try{
      const content=(await file.text()).replace(/^\\uFEFF/,'')
      const lines=content.split(/\\r?\\n/).filter(x=>x.trim())
      if(lines.length<2)throw new Error('الملف لا يحتوي على سجلات')
      const delimiter=lines[0].includes(';')?';':','
      const cells=(line:string)=>line.split(delimiter).map(x=>x.trim().replace(/^"|"$/g,'').replace(/""/g,'"'))
      const headers=cells(lines[0])
      const codeIndex=headers.findIndex(x=>x.includes('رقم الموظف')||x.toLowerCase()==='employee_no')
      const nameIndex=headers.findIndex(x=>x.includes('اسم الموظف')||x.toLowerCase()==='full_name')
      if(codeIndex<0||nameIndex<0)throw new Error('يجب أن يحتوي الملف على عمودي رقم الموظف واسم الموظف')
      const rows=lines.slice(1).map(cells).filter(x=>x[codeIndex]&&x[nameIndex]).map(x=>({employee_no:x[codeIndex],full_name:x[nameIndex]}))
      if(!rows.length)throw new Error('لم يتم العثور على بيانات موظفين صالحة')
      const {data,error}=await supabase.rpc('hr_admin_import_leave_employee_roster',{p_rows:rows})
      if(error)throw error
      setNotice('تم استيراد وتحديث '+data+' سجل تحقق مختصر. لم تُنشأ ملفات موارد بشرية تفصيلية.')
    }catch(error:any){setNotice('تعذر استيراد القائمة: '+(error?.message||'تحقق من صيغة CSV'))}
    finally{setRosterImportBusy(false);e.target.value=''}
  }

  async function confirmReturn(r:RequestRow){
    if(!supabase||!user)return
    setBusy(true)
    const {error}=await supabase.rpc('hr_confirm_leave_return',{p_request_id:r.id,p_note:null})
    setBusy(false)
    if(error){setNotice('تعذر تسجيل مباشرة العمل: '+error.message);return}
    setNotice('تم تسجيل تأكيد العودة وإشعار الأطراف المعنية.')
    await loadData(user)
  }

  async function signUpEmployee(){
    if(!supabase||mode!=='employee'){return}
    if(!email.trim()||password.length<8){setNotice('أدخل البريد الإلكتروني وكلمة مرور لا تقل عن 8 أحرف.');return}
    setBusy(true);setNotice('')
    const {data,error}=await supabase.auth.signUp({email:email.trim(),password})
    setBusy(false)
    if(error){setNotice('تعذر إنشاء الحساب: '+error.message);return}
    if(data.session&&data.user){
      setUser(data.user);await loadData(data.user);await loadEmployeeIdentity(data.user)
      setNotice('تم إنشاء الحساب. أكمل التحقق من الاسم والكود الوظيفي.')
    }else{
      setNotice('تم إرسال طلب إنشاء الحساب. تحقق من بريدك الإلكتروني لتأكيده، ثم سجل الدخول وأكمل التحقق الوظيفي.')
    }
  }

  async function signIn(e:React.FormEvent){
    e.preventDefault();if(!supabase)return
    setBusy(true);setNotice('')
    const {data,error}=await supabase.auth.signInWithPassword({email:email.trim(),password})
    setBusy(false)
    if(error){setNotice('تعذر تسجيل الدخول: '+error.message);return}
    setUser(data.user);await loadData(data.user);await loadEmployeeIdentity(data.user)
  }

  async function submitRequest(e:React.FormEvent){
    e.preventDefault();if(!supabase||!user)return
    if(mode==='employee'&&!employeeIdentity){setNotice('تحقق من بياناتك الوظيفية أولاً.');return}
    if(form.end_date<form.start_date){setNotice('تاريخ النهاية لا يمكن أن يسبق تاريخ البداية.');return}
    if(!form.direct_manager_user_id){setNotice('اختر المسؤول المباشر أولاً.');return}
    if(form.parent_request_id&&!approvedRequests.some(r=>r.id===form.parent_request_id)){setNotice('اختر طلب إجازة سابقاً معتمداً من سجلك.');return}
    setBusy(true);setNotice('')
    const {data,error}=await supabase.rpc('hr_create_leave_request_dynamic',{
      p_employee_full_name:form.employee_full_name,p_employee_no:form.employee_no,p_department_name:form.department_name,
      p_job_title:form.job_title,p_employee_category:form.employee_category,p_section_name:form.section_name,p_shift_name:form.shift_name,
      p_leave_type:form.leave_type,p_start_date:form.start_date,p_end_date:form.end_date,p_reason:form.reason,
      p_substitute_name:form.substitute_name,p_substitute_employee_no:form.substitute_employee_no||null,p_substitute_signature:form.substitute_signature,
      p_direct_manager_user_id:form.direct_manager_user_id,p_is_extension:Boolean(form.parent_request_id),
      p_parent_request_id:form.parent_request_id||null
    })
    setBusy(false)
    if(error){setNotice('لم يتم إرسال الطلب: '+error.message);return}
    const pushError=await dispatchPush(data)
    setNotice(pushError?'تم حفظ الطلب وإحالته، لكن تعذر إرسال الإشعار الفوري لهذا الجهاز/المستلمين: '+pushError:'تم إرسال الطلب وإحالته إلى المسؤول المباشر وإرسال الإشعارات الفورية للمستلمين المسجلين.')
    setForm({employee_full_name:employeeIdentity?.full_name||'',employee_no:employeeIdentity?.employee_no||'',department_name:'',job_title:'',employee_category:'worker',section_name:'',shift_name:'',leave_type:'special',start_date:'',end_date:'',reason:'',substitute_name:'',substitute_employee_no:'',substitute_signature:'',direct_manager_user_id:'',parent_request_id:''})
    await loadData(user)
  }

  async function saveApprover(e:React.FormEvent){
    e.preventDefault();if(!supabase)return
    setBusy(true);setNotice('')
    const {error}=await supabase.rpc('hr_admin_upsert_leave_approver_by_email',{
      p_user_email:directoryForm.email,p_display_name:directoryForm.display_name,p_employee_code:directoryForm.employee_code||null,
      p_role_key:directoryForm.role_key,p_department_id:null,p_department_label:directoryForm.department_label||null,p_shift_label:directoryForm.shift_label||null
    })
    setBusy(false)
    if(error){setNotice('تعذر حفظ المعتمد: '+error.message);return}
    setNotice('تم تسجيل المعتمد وربط صلاحية مسار الإجازات بنجاح.')
    setDirectoryForm({email:'',display_name:'',employee_code:'',role_key:'direct_manager',department_label:'',shift_label:''})
    await loadDirectory()
  }

  async function decide(a:ApprovalRow){
    if(!supabase||!user)return
    const signature=signatures[a.id]?.trim()
    if(!signature){setNotice('اكتب الاسم الكامل للمعتمد كتوقيع إلكتروني.');return}
    const currentRequest=assignedRequests.find(r=>r.id===a.request_id)
    const roles=nextRole(a.stage_key,currentRequest?.employee_category||'worker',a.stage_order)
    const next=nextUsers[a.id]||''
    if(roles.length&&!next){setNotice('اختر المعتمد التالي قبل اعتماد الطلب.');return}
    setBusy(true);setNotice('')
    const {data,error}=await supabase.rpc('hr_process_leave_approval',{
      p_approval_id:a.id,p_decision:'approved',p_signature_name:signature,
      p_comments:comments[a.id]||null,p_next_approver_user_id:next||null
    })
    setBusy(false)
    if(error){setNotice('تعذر إتمام الاعتماد: '+error.message);return}
    const pushError=await dispatchPush(data)
    setNotice(pushError?'تم حفظ قرار الاعتماد وتحويل الطلب، لكن تعذر إرسال الإشعار الفوري: '+pushError:(a.stage_key==='hr_manager'||(a.stage_key==='general_manager'&&a.stage_order===4))?'اكتمل الاعتماد النهائي وأُرشف الطلب وأُرسلت الإشعارات.':'تم الاعتماد وتحويل الطلب وإشعار المرحلة التالية.')
    setSignatures(old=>({...old,[a.id]:''}));setComments(old=>({...old,[a.id]:''}));setNextUsers(old=>({...old,[a.id]:''}))
    await loadData(user)
  }

  async function reject(a:ApprovalRow){
    if(!supabase||!user)return
    const signature=signatures[a.id]?.trim()
    if(!signature){setNotice('اكتب الاسم الكامل للمعتمد كتوقيع إلكتروني.');return}
    if(!comments[a.id]?.trim()){setNotice('اكتب سبب الرفض قبل تسجيل القرار.');return}
    setBusy(true)
    const {data,error}=await supabase.rpc('hr_process_leave_approval',{p_approval_id:a.id,p_decision:'rejected',p_signature_name:signature,p_comments:comments[a.id],p_next_approver_user_id:null})
    setBusy(false)
    if(error){setNotice('تعذر رفض الطلب: '+error.message);return}
    const pushError=await dispatchPush(data)
    setNotice(pushError?'تم تسجيل الرفض وتوثيق السبب، لكن تعذر إرسال الإشعار الفوري: '+pushError:'تم رفض الطلب وتوثيق السبب وإشعار الأطراف المعنية.')
    await loadData(user)
  }

  async function markRead(id:string){
    if(!supabase)return
    await supabase.from('hr_notifications').update({read_at:new Date().toISOString()}).eq('id',id)
    setNotifications(old=>old.map(n=>n.id===id?{...n,read_at:new Date().toISOString()}:n))
  }

  async function printRequest(r:RequestRow){
    if(r.status!=='approved'||!r.archived_at){setNotice('لا يمكن طباعة نموذج نهائي قبل اكتمال جميع الاعتمادات والأرشفة.');return}
    const {data:signoffs,error}=await supabase!.from('hr_leave_approvals').select('stage_key,stage_order,status,signature_name,signed_at,is_delegate,comments').eq('request_id',r.id).order('stage_order')
    if(error){setNotice('تعذر تحميل سجل التواقيع: '+error.message);return}
    const signRows=(signoffs||[]).map(a=>'<tr><td>'+esc(a.stage_order)+'</td><td>'+esc(stageLabels[a.stage_key]||a.stage_key)+'</td><td>'+esc(a.signature_name||'—')+'</td><td>'+esc(a.signed_at?new Date(a.signed_at).toLocaleString('ar'):'—')+'</td><td>'+esc(a.status==='approved'?'معتمد':a.status==='rejected'?'مرفوض':'غير مكتمل')+'</td><td>'+esc(a.comments||'—')+'</td></tr>').join('')
    const html='<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>إجازة '+esc(r.employee_full_name)+'</title><style>body{font-family:Tahoma,Arial;margin:24px;line-height:1.8;color:#222}header{text-align:center;border-bottom:3px solid #a51227;padding-bottom:12px}h1,h2{color:#a51227}.grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}.grid p{border:1px solid #ddd;padding:8px;margin:0}table{width:100%;border-collapse:collapse;margin-top:12px;font-size:12px}td,th{border:1px solid #bbb;padding:6px;text-align:right}th{background:#f5e8ea}</style><body><header><h1>شركة ألوان الكناري للصناعات الغذائية</h1><h2>إدارة الموارد البشرية — نموذج إجازة معتمد نهائياً</h2><p>رقم الطلب: '+esc(r.id)+'</p></header><div class="grid"><p><b>الموظف:</b> '+esc(r.employee_full_name)+'</p><p><b>الكود الوظيفي:</b> '+esc(r.employee_no_snapshot)+'</p><p><b>الإدارة:</b> '+esc(r.department_name_snapshot)+'</p><p><b>القسم:</b> '+esc(r.section_name)+'</p><p><b>الوظيفة:</b> '+esc(r.job_title_snapshot)+'</p><p><b>الفئة:</b> '+esc(categoryLabels[r.employee_category])+'</p><p><b>نوع الإجازة:</b> '+esc(leaveTypes[r.leave_type])+'</p><p><b>الفترة:</b> '+dateLabel(r.start_date)+' إلى '+dateLabel(r.end_date)+'</p><p><b>البديل:</b> '+esc(r.substitute_name)+'</p><p><b>كود البديل:</b> '+esc(r.substitute_employee_no||'غير مطلوب لهذه الفئة')+'</p><p><b>توقيع البديل:</b> '+esc(r.substitute_signature)+'</p><p><b>تاريخ الاعتماد النهائي:</b> '+esc(r.archived_at?new Date(r.archived_at).toLocaleString('ar'):'—')+'</p></div><h2>سجل التواقيع والاعتمادات</h2><table><thead><tr><th>المرحلة</th><th>جهة الاعتماد</th><th>التوقيع</th><th>التاريخ والوقت</th><th>الحالة</th><th>ملاحظات</th></tr></thead><tbody>'+signRows+'</tbody></table><p style="margin-top:28px">ختم الموارد البشرية: ____________________</p></body></html>'
    const w=window.open('','_blank');if(!w){setNotice('اسمح بالنوافذ المنبثقة للطباعة.');return}w.document.write(html);w.document.close()
  }

  if(!supabase)return <section className="leave-page" dir="rtl"><p>تعذر الاتصال بقاعدة البيانات.</p></section>
  const client=supabase
  if(!user)return <main className="leave-page" dir="rtl"><section className="leave-login"><h1>{mode==='employee'?'بوابة طلبات الإجازات':'بوابة اعتماد الإجازات'}</h1><p>شركة ألوان الكناري للصناعات الغذائية</p><form onSubmit={signIn}><label>البريد الإلكتروني<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required/></label><label>كلمة المرور<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required/></label><button disabled={busy}>{busy?'جارٍ الدخول...':'تسجيل الدخول'}</button></form>{mode==='employee'&&<button type="button" className="leave-quiet" disabled={busy} onClick={()=>void signUpEmployee()}>إنشاء حساب موظف جديد</button>}{notice&&<p className="leave-notice">{notice}</p>}</section></main>

  if(mode==='employee'&&!employeeIdentity)return <main className="leave-page" dir="rtl"><section className="leave-login"><h1>التحقق من الموظف الرسمي</h1><p>أدخل الاسم الكامل والكود الوظيفي كما وردا في سجل الشركة. لا تُنشأ لك بطاقة موارد بشرية جديدة.</p><form onSubmit={verifyEmployee}><label>الكود الوظيفي<input required value={identityCode} onChange={e=>setIdentityCode(e.target.value)} /></label><label>الاسم الكامل<input required value={identityName} onChange={e=>setIdentityName(e.target.value)} /></label><button disabled={busy}>{busy?'جارٍ التحقق...':'تحقق وفعّل بوابة الإجازات'}</button></form>{notice&&<p className="leave-notice">{notice}</p>}<button className="leave-quiet" onClick={async()=>{await client.auth.signOut();setUser(null)}}>تسجيل الخروج</button></section></main>

  return <main className="leave-page" dir="rtl">
    <header className="leave-header"><div><span>شركة ألوان الكناري للصناعات الغذائية</span><h1>{mode==='admin'?'إدارة الإجازات ومسارات الاعتماد':'بوابة الموظف — الإجازات والبدلاء'}</h1><p>{mode==='admin'?'اعتمادات متتابعة باختيار المعتمد التالي في كل مرحلة':'تقديم الطلب ومتابعة حالته دون الحاجة إلى ملف موظف مسبق'}</p></div><div className="leave-header-actions">{unread>0&&<span className="leave-unread">إشعارات غير مقروءة: {unread}</span>}<button className="leave-quiet" onClick={()=>void enablePush()}>{pushEnabled?'الإشعارات مفعّلة':'تفعيل إشعارات هذا الجهاز'}</button><button className="leave-quiet" onClick={()=>void loadData(user)}>تحديث</button><button className="leave-quiet" onClick={async()=>{await client.auth.signOut();setUser(null)}}>تسجيل الخروج</button></div></header>
    {notice&&<div className="leave-notice" role="status">{notice}<button onClick={()=>setNotice('')}>إخفاء</button></div>}
    {mode==='admin'?<>
      <nav className="leave-tabs"><button className={tab==='approvals'?'active':''} onClick={()=>setTab('approvals')}>اعتماداتي ({approvals.length})</button>{isAdmin&&<button className={tab==='directory'?'active':''} onClick={()=>setTab('directory')}>دليل المعتمدين</button>}{isAdmin&&<button className={tab==='archive'?'active':''} onClick={()=>setTab('archive')}>الأرشيف ({archivedRequests.length})</button>}<button className="leave-quiet" onClick={()=>void loadData(user)}>تحديث</button></nav>
      {tab==='approvals'&&<section className="leave-card"><h2>الطلبات المسندة إليّ</h2><p>لا يمكنك اعتماد طلب قبل اكتمال المرحلة السابقة. يجب اختيار المسؤول التالي قبل التوقيع.</p>{approvals.map(a=>{const r=assignedRequests.find(x=>x.id===a.request_id);if(!r)return null;const roles=nextRole(a.stage_key,r.employee_category,a.stage_order);const choices=directory.filter(d=>roles.includes(d.role_key)&&(!d.department_label||!r.department_name_snapshot||d.department_label.trim()===r.department_name_snapshot.trim()));return <article className="leave-request-card" key={a.id}><div className="leave-card-top"><div><b>{r.employee_full_name} — {r.employee_no_snapshot}</b><small>{r.department_name_snapshot||'—'} · {r.section_name||'—'} · {r.shift_name||'—'}</small></div><span className="leave-pending">{a.stage_key==='general_manager'&&a.stage_order===4?'المدير العام — اعتماد نهائي':stageLabels[a.stage_key]}</span></div><div className="leave-facts"><span>{leaveTypes[r.leave_type]}</span><span>{dateLabel(r.start_date)} إلى {dateLabel(r.end_date)}</span><span>{categoryLabels[r.employee_category]}</span><span>البديل: {r.substitute_name}</span></div>{r.reason&&<p>{r.reason}</p>}{roles.length>0&&<label>{nextStageLabel(a.stage_key,r.employee_category,a.stage_order)}<select value={nextUsers[a.id]||''} onChange={e=>setNextUsers(old=>({...old,[a.id]:e.target.value}))}><option value="">اختر المعتمد التالي</option>{choices.map(d=><option key={d.id} value={d.user_id}>{d.display_name}{d.employee_code?' — '+d.employee_code:''}{d.department_label?' — '+d.department_label:''}</option>)}</select></label>}<label>ملاحظات الاعتماد<textarea rows={2} value={comments[a.id]||''} onChange={e=>setComments(old=>({...old,[a.id]:e.target.value}))}/></label><label>التوقيع الإلكتروني — الاسم الكامل<input value={signatures[a.id]||''} onChange={e=>setSignatures(old=>({...old,[a.id]:e.target.value}))}/></label><div className="leave-actions"><button disabled={busy} onClick={()=>void decide(a)}>اعتماد وتحويل للمرحلة التالية</button><button className="leave-danger" disabled={busy} onClick={()=>void reject(a)}>رفض الطلب</button></div></article>})}{!approvals.length&&<p className="leave-empty">{busy?'جارٍ التحميل...':'لا توجد طلبات بانتظار اعتمادك.'}</p>}</section>}
      {tab==='archive'&&isAdmin&&<section className="leave-card"><h2>أرشيف الإجازات المعتمدة نهائياً</h2><p>الطلبات التي اكتملت جميع مراحل اعتمادها وحُفظت في الأرشيف الرسمي.</p><div className="leave-table-wrap"><table><thead><tr><th>الموظف</th><th>الكود الوظيفي</th><th>الإدارة</th><th>نوع الإجازة</th><th>الفترة</th><th>تاريخ الأرشفة</th><th>متابعة العودة</th><th>الإجراء</th></tr></thead><tbody>{archivedRequests.map(r=><tr key={r.id}><td>{r.employee_full_name}</td><td>{r.employee_no_snapshot}</td><td>{r.department_name_snapshot||'—'}</td><td>{leaveTypes[r.leave_type]}</td><td>{dateLabel(r.start_date)} — {dateLabel(r.end_date)}</td><td>{r.archived_at?new Date(r.archived_at).toLocaleString('ar'):'—'}</td><td>{r.return_status==='returned'?'تم تأكيد العودة':r.return_status==='review_required'?'بانتظار مراجعة مباشرة العمل':'بانتظار تأكيد العودة'}{r.return_status!=='returned'&&<button className="leave-quiet" disabled={busy} onClick={()=>void confirmReturn(r)}>تأكيد مباشرة العمل</button>}</td><td><button className="leave-quiet" onClick={()=>void printRequest(r)}>طباعة</button><button className="leave-quiet" onClick={()=>window.open('https://wa.me/?text='+encodeURIComponent('إجازة معتمدة من شركة ألوان الكناري للصناعات الغذائية للموظف '+r.employee_full_name+'، من '+dateLabel(r.start_date)+' إلى '+dateLabel(r.end_date)+'. رقم الطلب: '+r.id),'_blank','noopener,noreferrer')}>مشاركة واتساب</button></td></tr>)}{!archivedRequests.length&&<tr><td colSpan={8}>لا توجد طلبات مؤرشفة حتى الآن.</td></tr>}</tbody></table></div></section>}
      {tab==='directory'&&isAdmin&&<section className="leave-card"><h2>دليل المعتمدين فقط</h2><p>تُسجل هنا حسابات المسؤولين والمدراء ومراقبي الدوام ومدير الموارد البشرية أو نائبه. لا تُسجل قائمة الموظفين في هذا الدليل.</p><div className="leave-roster-import"><label>استيراد قائمة الموظفين المختصرة (CSV — رقم الموظف والاسم فقط)<input type="file" accept=".csv,text/csv" onChange={e=>void importRosterFile(e)} disabled={rosterImportBusy}/></label>{rosterImportBusy&&<small>جارٍ استيراد القائمة والتحقق من الأكواد...</small>}</div><form className="leave-inline-form" onSubmit={saveApprover}><label>البريد الإلكتروني للحساب<input type="email" required value={directoryForm.email} onChange={e=>setDirectoryForm({...directoryForm,email:e.target.value})}/></label><label>الاسم الكامل<input required value={directoryForm.display_name} onChange={e=>setDirectoryForm({...directoryForm,display_name:e.target.value})}/></label><label>الكود الوظيفي<input required value={directoryForm.employee_code} onChange={e=>setDirectoryForm({...directoryForm,employee_code:e.target.value})}/></label><label>الدور الإداري<select value={directoryForm.role_key} onChange={e=>setDirectoryForm({...directoryForm,role_key:e.target.value})}>{Object.entries(roleLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label>الإدارة / القسم<input value={directoryForm.department_label} onChange={e=>setDirectoryForm({...directoryForm,department_label:e.target.value})}/></label><label>الوردية (لمطابق الدوام)<input value={directoryForm.shift_label} onChange={e=>setDirectoryForm({...directoryForm,shift_label:e.target.value})}/></label><button disabled={busy}>{busy?'جارٍ الحفظ...':'إضافة / تحديث المعتمد'}</button></form><div className="leave-table-wrap"><table><thead><tr><th>الاسم</th><th>الكود</th><th>الدور</th><th>الإدارة</th><th>الوردية</th><th>الحالة</th></tr></thead><tbody>{directory.map(d=><tr key={d.id}><td>{d.display_name}</td><td>{d.employee_code||'—'}</td><td>{roleLabels[d.role_key]||d.role_key}</td><td>{d.department_label||'—'}</td><td>{d.shift_label||'—'}</td><td>{d.is_active?'نشط':'موقوف'}</td></tr>)}{!directory.length&&<tr><td colSpan={6}>لم تتم إضافة أي معتمد حتى الآن.</td></tr>}</tbody></table></div></section>}
    </>:<>
      <nav className="leave-tabs">{directory.some(d=>d.user_id===user?.id&&d.role_key==='direct_manager')&&<button className={tab==='approvals'?'active':''} onClick={()=>setTab('approvals')}>اعتمادات المسؤول المباشر ({approvals.length})</button>}<button className={tab==='request'?'active':''} onClick={()=>setTab('request')}>طلب إجازة</button><button className={tab==='history'?'active':''} onClick={()=>setTab('history')}>طلباتي السابقة ({requests.length})</button></nav>
      {directory.some(d=>d.user_id===user?.id&&d.role_key==='direct_manager')&&tab==='approvals'&&<section className="leave-card"><h2>طلبات الموظفين التابعين لي</h2><p>راجع الطلب ثم وقّع في خانة المسؤول المباشر. لا يمكن تجاوز المرحلة التالية في التسلسل المعتمد.</p>{approvals.map(a=>{const r=assignedRequests.find(x=>x.id===a.request_id);if(!r)return null;const roles=nextRole(a.stage_key,r.employee_category,a.stage_order);const choices=directory.filter(d=>roles.includes(d.role_key)&&(!d.department_label||!r.department_name_snapshot||d.department_label.trim()===r.department_name_snapshot.trim()));return <article className="leave-request-card" key={a.id}><div className="leave-card-top"><div><b>{r.employee_full_name} — {r.employee_no_snapshot}</b><small>{r.department_name_snapshot||'—'} · {r.section_name||'—'} · {r.shift_name||'—'}</small></div><span className="leave-pending">{stageLabels[a.stage_key]||a.stage_key}</span></div><div className="leave-facts"><span>{leaveTypes[r.leave_type]}</span><span>{dateLabel(r.start_date)} إلى {dateLabel(r.end_date)}</span><span>{categoryLabels[r.employee_category]}</span><span>البديل: {r.substitute_name}</span></div>{r.reason&&<p>{r.reason}</p>}{roles.length>0&&<label>{nextStageLabel(a.stage_key,r.employee_category,a.stage_order)}<select value={nextUsers[a.id]||''} onChange={e=>setNextUsers(old=>({...old,[a.id]:e.target.value}))}><option value="">اختر المعتمد التالي</option>{choices.map(d=><option key={d.id} value={d.user_id}>{d.display_name}{d.employee_code?' — '+d.employee_code:''}</option>)}</select></label>}<label>ملاحظات الاعتماد<textarea rows={2} value={comments[a.id]||''} onChange={e=>setComments(old=>({...old,[a.id]:e.target.value}))}/></label><label>التوقيع الإلكتروني — الاسم الكامل<input value={signatures[a.id]||''} onChange={e=>setSignatures(old=>({...old,[a.id]:e.target.value}))}/></label><div className="leave-actions"><button disabled={busy} onClick={()=>void decide(a)}>اعتماد وتوقيع وتحويل</button><button className="leave-danger" disabled={busy} onClick={()=>void reject(a)}>رفض الطلب</button></div></article>})}{!approvals.length&&<p className="leave-empty">{busy?'جارٍ التحميل...':'لا توجد طلبات بانتظار اعتمادك.'}</p>}</section>}
      {tab==='request'&&<section className="leave-card"><h2>تقديم طلب إجازة</h2><form className="leave-form" onSubmit={submitRequest}><label>الاسم الكامل<input required readOnly={mode==='employee'} value={form.employee_full_name} onChange={e=>setForm({...form,employee_full_name:e.target.value})}/></label><label>الكود الوظيفي<input required readOnly={mode==='employee'} value={form.employee_no} onChange={e=>setForm({...form,employee_no:e.target.value})}/></label><label>الإدارة<input required value={form.department_name} onChange={e=>setForm({...form,department_name:e.target.value})}/></label><label>المسمى الوظيفي<input required value={form.job_title} onChange={e=>setForm({...form,job_title:e.target.value})}/></label><label>الفئة الوظيفية<select value={form.employee_category} onChange={e=>setForm({...form,employee_category:e.target.value})}><option value="worker">عمالة</option><option value="supervisor">مشرف</option><option value="administrative">إداري</option></select></label><label>القسم<input value={form.section_name} onChange={e=>setForm({...form,section_name:e.target.value})}/></label><label>الوردية<input value={form.shift_name} onChange={e=>setForm({...form,shift_name:e.target.value})}/></label><label>المسؤول المباشر<select required value={form.direct_manager_user_id} onChange={e=>setForm({...form,direct_manager_user_id:e.target.value})}><option value="">اختر المسؤول المباشر</option>{directory.filter(d=>d.role_key==='direct_manager'&&(!d.department_label||!form.department_name||d.department_label.trim()===form.department_name.trim())).map(d=><option key={d.id} value={d.user_id}>{d.display_name}{d.employee_code?' — '+d.employee_code:''}</option>)}</select></label><label>نوع الإجازة<select value={form.leave_type} onChange={e=>setForm({...form,leave_type:e.target.value})}>{Object.entries(leaveTypes).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label>بداية الإجازة<input type="date" required value={form.start_date} onChange={e=>setForm({...form,start_date:e.target.value})}/></label><label>نهاية الإجازة<input type="date" min={form.start_date} required value={form.end_date} onChange={e=>setForm({...form,end_date:e.target.value})}/></label><label className="full">سبب الإجازة<textarea rows={3} value={form.reason} onChange={e=>setForm({...form,reason:e.target.value})}/></label><div className="leave-substitute"><h3>بيانات البديل</h3><label>اسم البديل<input required value={form.substitute_name} onChange={e=>setForm({...form,substitute_name:e.target.value})}/></label>{form.employee_category==='administrative'&&<label>الكود الوظيفي للبديل<input required value={form.substitute_employee_no} onChange={e=>setForm({...form,substitute_employee_no:e.target.value})}/></label>}<label>توقيع البديل — كتابة الاسم الكامل<input required value={form.substitute_signature} onChange={e=>setForm({...form,substitute_signature:e.target.value})}/></label></div><label className="full">تمديد إجازة معتمدة سابقاً (اختياري)<select value={form.parent_request_id} onChange={e=>setForm({...form,parent_request_id:e.target.value})}><option value="">طلب إجازة جديد</option>{approvedRequests.map(r=><option key={r.id} value={r.id}>{r.id.slice(0,8)} — {dateLabel(r.start_date)} إلى {dateLabel(r.end_date)}</option>)}</select></label><p className="leave-help">بعد الإرسال، يختار المسؤول المباشر المرحلة التالية وفق فئة الموظف: العمال والمشرفون يمر طلبهم بمدير عام الإدارة ثم مراقب الدوام ثم الموارد البشرية؛ والإداريون يمر طلبهم بمدير الإدارة ثم مراقب الدوام ثم المدير العام.</p><button disabled={busy||!directory.some(d=>d.role_key==='direct_manager')}>{busy?'جارٍ الإرسال...':'إرسال طلب الإجازة'}</button></form></section>}
      {tab==='history'&&<section className="leave-card"><h2>سجل طلباتي</h2><div className="leave-table-wrap"><table><thead><tr><th>رقم الطلب</th><th>نوع الإجازة</th><th>الفترة</th><th>الحالة</th><th>الإجراء</th></tr></thead><tbody>{requests.map(r=><tr key={r.id}><td>{r.id.slice(0,8)}</td><td>{leaveTypes[r.leave_type]}{r.is_extension?' — تمديد':''}</td><td>{dateLabel(r.start_date)} — {dateLabel(r.end_date)}</td><td>{r.status==='approved'?'معتمدة نهائياً':r.status==='rejected'?'مرفوضة':'قيد الاعتماد'}{r.status==='approved'?' · '+(r.return_status==='returned'?'تمت العودة':r.return_status==='review_required'?'مراجعة العودة مطلوبة':'متابعة العودة'):''}</td><td>{r.status==='approved'?<><button className="leave-quiet" onClick={()=>void printRequest(r)}>طباعة</button><button className="leave-quiet" onClick={()=>window.open('https://wa.me/?text='+encodeURIComponent('إجازة معتمدة من شركة ألوان الكناري للصناعات الغذائية للموظف '+r.employee_full_name+'، من '+dateLabel(r.start_date)+' إلى '+dateLabel(r.end_date)+'. رقم الطلب: '+r.id),'_blank','noopener,noreferrer')}>مشاركة واتساب</button>{r.return_status!=='returned'&&r.end_date<=new Date().toLocaleDateString('en-CA')&&<button className="leave-quiet" disabled={busy} onClick={()=>void confirmReturn(r)}>تأكيد العودة للعمل</button>}</>:'—'}</td></tr>)}{!requests.length&&<tr><td colSpan={5}>لا توجد طلبات سابقة.</td></tr>}</tbody></table></div></section>}
    </>}
    <section className="leave-card leave-notifications"><h2>الإشعارات</h2>{notifications.slice(0,8).map(n=><article key={n.id} className={n.read_at?'':'unread'}><div><b>{n.title}</b><p>{n.body}</p><small>{new Date(n.created_at).toLocaleString('ar')}</small></div>{!n.read_at&&<button className="leave-quiet" onClick={()=>void markRead(n.id)}>تمت القراءة</button>}</article>)}{!notifications.length&&<p className="leave-empty">لا توجد إشعارات حالياً.</p>}</section>
    <footer className="leave-footer">شركة ألوان الكناري للصناعات الغذائية — نظام إدارة الإجازات والبدلاء</footer>
  </main>
}
