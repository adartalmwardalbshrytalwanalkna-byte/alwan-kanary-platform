import { useEffect, useMemo, useState } from 'react'
import { RefreshCw, Layers3, ClipboardCheck } from 'lucide-react'
import { supabase } from './lib/supabase'

type Batch = {
  batch_id:string; specialty_code:string; specialty_name_ar:string; qualification_code:string
  qualification_name_ar:string; qualification_rank:number; model_number:number; status:string
  question_count:number; expected_question_count:number; created_at:string
}

export default function ExamAuthoringBatches() {
  const [rows,setRows]=useState<Batch[]>([])
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const [filter,setFilter]=useState('all')
  const load=async()=>{
    if(!supabase){setError('اتصال قاعدة البيانات غير متاح.');setLoading(false);return}
    setLoading(true);setError('')
    const {data,error}=await supabase.rpc('admin_list_exam_authoring_batches')
    if(error){setError('تعذر تحميل دفعات التأليف: '+error.message);setRows([])}
    else setRows((data||[]) as Batch[])
    setLoading(false)
  }
  useEffect(()=>{void load()},[])
  const visible=useMemo(()=>filter==='all'?rows:rows.filter(x=>x.status===filter),[rows,filter])
  const totalQuestions=rows.reduce((n,x)=>n+Number(x.question_count||0),0)
  const completed=rows.filter(x=>Number(x.question_count)===50).length
  return <section className="build-center-card" style={{marginBottom:18}}>
    <div className="build-center-card-title">
      <h3><Layers3 size={18}/> دفعات بناء النماذج حسب التخصص والمؤهل</h3>
      <button type="button" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> تحديث الدفعات</button>
    </div>
    <p>مساحة تأليف منفصلة عن الاختبارات المنشورة. كل دفعة تمثل نموذجاً واحداً لمؤهل محدد، ولا تنتقل للمراجعة قبل اكتمال 50 سؤالاً والتحقق من أربعة خيارات ومفتاح الإجابة.</p>
    <div className="build-center-result-counts">
      <span>{rows.length} نموذجاً مخططاً</span><span>{totalQuestions} سؤالاً مدخلاً</span><span>{completed} نموذجاً مكتملاً</span>
    </div>
    <label style={{display:'block',margin:'12px 0'}}>تصفية الحالة
      <select value={filter} onChange={e=>setFilter(e.target.value)}>
        <option value="all">كل الحالات</option><option value="draft">مسودة</option><option value="ai_review">مراجعة الذكاء الاصطناعي</option><option value="human_review">مراجعة المدير</option><option value="approved">معتمد</option><option value="published">منشور</option><option value="rejected">مرفوض</option>
      </select>
    </label>
    {error&&<p className="build-center-error-text" role="alert">{error}</p>}
    {loading?<p className="build-center-empty">جارٍ تحميل الدفعات...</p>:!visible.length?<p className="build-center-empty">لا توجد دفعات بهذه الحالة.</p>:
      <div className="build-center-workflow-list">{visible.map(batch=><article className="build-center-workflow" key={batch.batch_id}>
        <header><div><b>{batch.specialty_name_ar}</b><small>{batch.qualification_name_ar} · النموذج {batch.model_number}</small></div><span className={'build-center-status '+(batch.status==='draft'?'pending':batch.status==='published'?'done':'review')}>{batch.status}</span></header>
        <div className="build-center-result-counts"><span>{batch.question_count} / 50 سؤالاً</span><span>{batch.question_count===50?'مكتمل عددياً':'بانتظار استكمال الأسئلة'}</span><button type="button" onClick={()=>window.dispatchEvent(new CustomEvent('alwan:open-model-review',{detail:batch}))}><ClipboardCheck size={15}/> مراجعة بشرية سريعة</button></div>
      </article>)}</div>}
    <p className="build-center-result-hint"><ClipboardCheck size={15}/> الاعتماد والنشر غير متاحين من هذه اللوحة حتى اكتمال المحتوى والمراجعة البشرية.</p>
  </section>
}
