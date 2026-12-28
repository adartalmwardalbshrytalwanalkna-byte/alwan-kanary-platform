import { useEffect, useMemo, useState } from 'react'
import { BadgeCheck, Clock3, Filter, RefreshCw, Search, ShieldCheck, XCircle } from 'lucide-react'
import { supabase } from './lib/supabase'

type Batch = {
  batch_id:string; specialty_code:string; specialty_name_ar:string; qualification_code:string
  qualification_name_ar:string; qualification_rank:number; model_number:number; status:string
  question_count:number; expected_question_count:number; created_at:string
}
type ApprovalState='approved'|'published'|'rejected'|'ready'|'incomplete'|'review'
const stateLabel:Record<ApprovalState,string>={approved:'معتمد بشرياً',published:'منشور',rejected:'مرفوض',ready:'جاهز لقرار المدير',incomplete:'غير مكتمل — لم يعتمد',review:'قيد المراجعة'}
const classify=(b:Batch):ApprovalState=>{
 if(b.status==='approved')return 'approved'
 if(b.status==='published')return 'published'
 if(b.status==='rejected')return 'rejected'
 if(b.status==='human_review')return 'review'
 return Number(b.question_count)>=Number(b.expected_question_count||50)&&Number(b.expected_question_count||50)===50?'ready':'incomplete'
}
export default function HumanApprovalsDashboard(){
 const [rows,setRows]=useState<Batch[]>([])
 const [loading,setLoading]=useState(true)
 const [error,setError]=useState('')
 const [filter,setFilter]=useState('all')
 const [search,setSearch]=useState('')
 const load=async()=>{
  if(!supabase){setError('اتصال قاعدة البيانات غير متاح.');setLoading(false);return}
  setLoading(true);setError('')
  const {data,error}=await supabase.rpc('admin_list_exam_authoring_batches')
  if(error){setRows([]);setError('تعذر تحميل سجل الاعتمادات البشرية: '+error.message)}
  else setRows((data||[]) as Batch[])
  setLoading(false)
 }
 useEffect(()=>{void load()},[])
 const counts=useMemo(()=>rows.reduce((a,b)=>{a[classify(b)]++;return a},{approved:0,published:0,rejected:0,ready:0,incomplete:0,review:0} as Record<ApprovalState,number>),[rows])
 const visible=useMemo(()=>rows.filter(b=>{
  const state=classify(b)
  const matches=filter==='all'||filter===state||(filter==='not_approved'&&!['approved','published'].includes(state))
  const q=search.trim().toLowerCase()
  const text=[b.specialty_name_ar,b.specialty_code,b.qualification_name_ar,b.qualification_code,String(b.model_number)].join(' ').toLowerCase()
  return matches&&(!q||text.includes(q))
 }),[rows,filter,search])
 return <section className="build-center-card human-approvals-dashboard" style={{marginBottom:20}}>
  <div className="build-center-card-title">
   <h3><ShieldCheck size={19}/> الاعتمادات البشرية</h3>
   <button type="button" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/>{loading?'جارٍ التحديث...':'تحديث الحالات'}</button>
  </div>
  <p>سجل موحد لمتابعة قرار كل نموذج بحسب التخصص والمؤهل ورقم النموذج. الجاهزية العددية لا تعني اعتماداً بشرياً؛ ولا يصبح النموذج معتمداً إلا بعد تسجيل قرار المدير.</p>
  <div className="build-center-result-counts">
   <span>{rows.length} نموذجاً في السجل</span><span>{counts.approved} معتمد بشرياً</span><span>{counts.ready} جاهز للقرار</span><span>{counts.incomplete} غير مكتمل</span><span>{counts.rejected} مرفوض</span>
  </div>
  <div className="human-approvals-filters">
   <label><Filter size={15}/> حالة الاعتماد
    <select value={filter} onChange={e=>setFilter(e.target.value)}>
     <option value="all">كل الحالات</option><option value="ready">جاهز لقرار المدير</option><option value="approved">معتمد بشرياً</option><option value="not_approved">لم يعتمد بعد</option><option value="incomplete">غير مكتمل</option><option value="review">قيد المراجعة</option><option value="rejected">مرفوض</option><option value="published">منشور</option>
    </select>
   </label>
   <label><Search size={15}/> بحث بالتخصص أو المؤهل أو النموذج
    <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="اكتب اسم التخصص أو المؤهل..."/>
   </label>
  </div>
  {error&&<p className="build-center-error-text" role="alert">{error}</p>}
  {loading?<p className="build-center-empty">جارٍ تحميل سجل الاعتمادات...</p>:!visible.length?<p className="build-center-empty">لا توجد نماذج مطابقة لهذا الفلتر.</p>:
   <div className="build-center-workflow-list">{visible.map(b=>{
    const state=classify(b),count=Number(b.question_count||0),expected=Number(b.expected_question_count||50)
    return <article className="build-center-workflow" key={b.batch_id}>
     <header><div><b>{b.specialty_name_ar}</b><small>{b.qualification_name_ar} · النموذج {b.model_number}</small></div>
      <span className={'build-center-status '+(state==='approved'||state==='published'?'done':state==='rejected'?'danger':state==='ready'||state==='review'?'review':'pending')}>{stateLabel[state]}</span>
     </header>
     <div className="build-center-result-counts"><span>{count} / {expected} سؤالاً</span><span>{state==='approved'?<><BadgeCheck size={14}/> قرار اعتماد مسجل</>:state==='rejected'?<><XCircle size={14}/> قرار رفض مسجل</>:<><Clock3 size={14}/> لا يوجد اعتماد بشري نهائي</>}</span></div>
    </article>
   })}</div>}
  <p className="build-center-result-hint"><ShieldCheck size={15}/> هذه النافذة للمتابعة والفرز؛ لا تغيّر حالات الاعتماد أو النشر تلقائياً.</p>
 </section>
}
