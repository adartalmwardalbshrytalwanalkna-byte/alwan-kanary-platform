import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, ClipboardCheck, RefreshCw, ShieldCheck, XCircle } from 'lucide-react'
import { supabase } from './lib/supabase'

type Batch = {
  batch_id:string; specialty_code:string; specialty_name_ar:string; qualification_code:string
  qualification_name_ar:string; model_number:number; status:string; question_count:number
  expected_question_count:number; created_at:string
}
type Audit = {
  audit_id:string; batch_id:string; specialty_name_ar:string; qualification_name_ar:string
  model_number:number; decision:string; note:string; question_count:number; created_at:string
}
export default function HumanApprovals(){
 const [batches,setBatches]=useState<Batch[]>([])
 const [audit,setAudit]=useState<Audit[]>([])
 const [notes,setNotes]=useState<Record<string,string>>({})
 const [expanded,setExpanded]=useState('')
 const [filter,setFilter]=useState('ready')
 const [loading,setLoading]=useState(true)
 const [busy,setBusy]=useState('')
 const [error,setError]=useState('')
 const [notice,setNotice]=useState('')
 const load=async()=>{
  if(!supabase){setError('اتصال قاعدة البيانات غير متاح.');setLoading(false);return}
  setLoading(true);setError('')
  const [b,a]=await Promise.all([
   supabase.rpc('admin_list_exam_authoring_batches'),
   supabase.rpc('admin_list_exam_human_approval_audit')
  ])
  if(b.error){setBatches([]);setError('تعذر تحميل نماذج الاعتماد: '+b.error.message)}else setBatches((b.data||[]) as Batch[])
  if(a.error){setAudit([]);setError(old=>old||'تعذر تحميل سجل الاعتمادات: '+a.error.message)}else setAudit((a.data||[]) as Audit[])
  setLoading(false)
 }
 useEffect(()=>{void load()},[])
 const ready=batches.filter(x=>Number(x.question_count)===50&&!['approved','published','rejected'].includes(x.status))
 const visible=useMemo(()=>batches.filter(x=>{
  if(filter==='ready')return Number(x.question_count)===50&&!['approved','published','rejected'].includes(x.status)
  if(filter==='incomplete')return Number(x.question_count)!==50
  return x.status===filter
 }),[batches,filter])
 const decide=async(batch:Batch,decision:'approved'|'rejected')=>{
  const typedNote=String(notes[batch.batch_id]||'').trim()
  const note=typedNote || (decision==='approved'?'اعتماد المدير بعد مراجعة النموذج.':'رفض المدير بعد مراجعة النموذج.')
  if(!supabase||busy)return
  setBusy(batch.batch_id);setError('');setNotice('')
  const {data,error}=await supabase.rpc('admin_review_exam_authoring_batch',{p_batch_id:batch.batch_id,p_decision:decision,p_note:note})
  if(error||data?.success!==true){const message='تعذر تسجيل القرار: '+(error?.message||data?.error||'لم يؤكد الخادم نجاح العملية.');setError(message);setNotice('لم يتم حفظ القرار. راجع سبب التعذر الظاهر هنا.')}
  else{setNotice(decision==='approved'?'تم تسجيل اعتمادك البشري للنموذج وتوثيقه.':'تم تسجيل رفض النموذج وتوثيقه.');setNotes(v=>({...v,[batch.batch_id]:''}));setExpanded('');setBatches(v=>v.map(item=>item.batch_id===batch.batch_id?{...item,status:decision}:item));const refreshedAudit=await supabase.rpc('admin_list_exam_human_approval_audit');if(!refreshedAudit.error)setAudit((refreshedAudit.data||[]) as Audit[])}
  setBusy('')
 }
 return <section className="build-center-card human-approvals-window" dir="rtl">
  <div className="build-center-card-title">
   <h3><ShieldCheck size={19}/> الاعتمادات البشرية</h3>
   <button type="button" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> تحديث</button>
  </div>
  <p>نافذة مستقلة لمراجعة نماذج الاختبارات بعد اكتمال 50 سؤالاً. لا يُسجل أي نموذج «معتمداً بشرياً» إلا بعد قرار صريح من مدير المنصة، مع حفظ الملاحظة وسجل التدقيق.</p>
  <div className="build-center-result-counts">
   <span>{batches.length} نموذجاً في خطة البناء</span><span>{ready.length} جاهزاً لقرار المدير</span><span>{audit.filter(x=>x.decision==='approved').length} اعتماداً بشرياً مسجلاً</span>
  </div>
  <label>عرض النماذج
   <select value={filter} onChange={e=>setFilter(e.target.value)}>
    <option value="ready">جاهز للاعتماد (50 سؤالاً)</option><option value="incomplete">غير مكتمل</option>
    <option value="draft">مسودات</option><option value="ai_review">مراجعة الذكاء الاصطناعي</option>
    <option value="human_review">مراجعة بشرية</option><option value="approved">معتمد بشرياً</option>
    <option value="rejected">مرفوض</option><option value="published">منشور</option>
   </select>
  </label>
  {error&&<p className="build-center-error-text" role="alert">{error}</p>}
  {notice&&<p className="build-center-security" role="status">{notice}</p>}
  {loading?<p className="build-center-empty">جارٍ تحميل قائمة الاعتمادات...</p>:!visible.length?<p className="build-center-empty">لا توجد نماذج ضمن هذا التصنيف حالياً.</p>:
   <div className="build-center-workflow-list">{visible.map(batch=>{
    const complete=Number(batch.question_count)===50
    const final=['approved','published','rejected'].includes(batch.status)
    return <article className="build-center-workflow" key={batch.batch_id}>
     <header><div><b>{batch.specialty_name_ar}</b><small>{batch.qualification_name_ar} · النموذج {batch.model_number}</small></div>
      <span className={'build-center-status '+(batch.status==='approved'?'done':batch.status==='rejected'?'danger':'pending')}>{batch.status==='approved'?'معتمد بشرياً':batch.status==='rejected'?'مرفوض':batch.status==='published'?'منشور':batch.status==='ai_review'?'مراجعة الذكاء الاصطناعي':batch.status==='human_review'?'بانتظار قرار المدير':'مسودة'}</span>
     </header>
     <div className="build-center-result-counts"><span>{batch.question_count} / 50 سؤالاً</span><span>{complete?'اكتمل العدد':'لا يمكن الاعتماد قبل اكتمال 50 سؤالاً'}</span></div>
     {!final&&complete&&<><button type="button" className="human-approval-toggle" onClick={()=>setExpanded(v=>v===batch.batch_id?'':batch.batch_id)}>{expanded===batch.batch_id?'إغلاق نافذة القرار':'فتح نافذة المراجعة والقرار'}</button>
      {expanded===batch.batch_id&&<div className="human-approval-decision">
       <label>ملاحظة المراجع البشري<textarea rows={3} value={notes[batch.batch_id]||''} onChange={e=>setNotes(v=>({...v,[batch.batch_id]:e.target.value}))} placeholder="اكتب سبب الاعتماد أو الملاحظات التي تتطلبها المراجعة..." /></label>
       <div className="human-approval-actions">
        <button type="button" disabled={!!busy} onClick={()=>void decide(batch,'approved')}><CheckCircle2 size={15}/>{busy===batch.batch_id?'جارٍ التسجيل...':'اعتماد بشري'}</button>
        <button type="button" disabled={!!busy} onClick={()=>void decide(batch,'rejected')}><XCircle size={15}/>رفض النموذج</button>
       </div>
       <small>يمكنك الاعتماد مباشرة دون كتابة ملاحظة؛ سيُحفظ توثيق افتراضي. وإذا كتبت ملاحظة فستحفظ كما هي. الاعتماد قرار بشري نهائي لهذا النموذج، وليس نتيجة تقييم الذكاء الاصطناعي.</small>
      </div>}</>}
    </article>
   })}</div>}
  <div className="human-approval-audit">
   <h4><ClipboardCheck size={16}/> سجل قرارات الاعتماد البشري</h4>
   {!audit.length?<p className="build-center-empty">لا توجد قرارات بشرية مسجلة بعد.</p>:audit.map(item=><article key={item.audit_id}>
    <div><b>{item.specialty_name_ar} · {item.qualification_name_ar} · النموذج {item.model_number}</b><span className={'build-center-status '+(item.decision==='approved'?'done':'danger')}>{item.decision==='approved'?'اعتماد بشري':'رفض'}</span></div>
    <p>{item.note}</p><small>{item.question_count} سؤالاً · {new Date(item.created_at).toLocaleString('ar')}</small>
   </article>)}
  </div>
 </section>
}
