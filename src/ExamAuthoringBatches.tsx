import { useEffect, useMemo, useState } from 'react'
import { RefreshCw, Layers3, ClipboardCheck } from 'lucide-react'
import { supabase } from './lib/supabase'

type Batch={
 batch_id:string
 specialty_code:string
 specialty_name_ar:string
 qualification_code:string
 qualification_name_ar:string
 qualification_rank:number
 model_number:number
 status:string
 question_count:number
 expected_question_count:number
 created_at:string
}
const statusLabels:Record<string,string>={draft:'مسودة',ai_review:'مراجعة الذكاء الاصطناعي',human_review:'مراجعة بشرية',approved:'معتمد تحريرياً',published:'منشور',rejected:'مرفوض'}
export default function ExamAuthoringBatches(){
 const [rows,setRows]=useState<Batch[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[filter,setFilter]=useState('all')
 const load=async()=>{
  if(!supabase){setError('اتصال قاعدة البيانات غير متاح');setLoading(false);return}
  setLoading(true)
  const {data,error}=await supabase.rpc('admin_list_exam_authoring_batches')
  if(error){setError(error.message);setRows([])}else{setError('');setRows((data||[]) as Batch[])}
  setLoading(false)
 }
 useEffect(()=>{void load()},[])
 const visible=useMemo(()=>filter==='all'?rows:rows.filter(x=>x.status===filter),[rows,filter])
 const complete=rows.filter(x=>Number(x.question_count)===50).length
 const groups=new Set(rows.map(x=>x.specialty_code+'|'+x.qualification_code)).size
 return <section className="build-center-card" style={{marginBottom:18}}>
  <div className="build-center-card-title"><h3><Layers3 size={18}/> بناء نماذج الاختبارات حسب التخصص والمؤهل</h3><button type="button" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> تحديث</button></div>
  <p>معيار البناء الحالي: خمسة نماذج مستقلة لكل تخصص ومؤهل مؤهل، و50 سؤالاً بالضبط في كل نموذج. النماذج هنا معزولة عن اختبارات المتقدمين ولا تُنشر تلقائياً.</p>
  <div className="build-center-result-counts"><span>{rows.length} دفعة تأليف</span><span>{groups} تركيبة تخصص ومؤهل</span><span>{complete} دفعة مكتملة العدد</span></div>
  <label>تصفية الحالة <select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">الكل</option><option value="draft">مسودة</option><option value="ai_review">مراجعة الذكاء الاصطناعي</option><option value="human_review">مراجعة بشرية</option><option value="approved">معتمد تحريرياً</option><option value="published">منشور</option><option value="rejected">مرفوض</option></select></label>
  {error&&<p role="alert" className="build-center-error-text">تعذر تحميل دفعات التأليف: {error}</p>}
  {loading?<p>جارٍ التحميل...</p>:<div className="build-center-workflow-list">{visible.map(b=><article className="build-center-workflow" key={b.batch_id}>
   <header><div><b>{b.specialty_name_ar}</b><small>المؤهل: {b.qualification_name_ar} · النموذج {b.model_number} من 5</small></div><span className="build-center-status">{statusLabels[b.status]||b.status}</span></header>
   <div className="build-center-result-counts"><span>{b.question_count}/50 سؤالاً</span><span>{b.question_count===50?'اكتمل العدد':'يحتاج استكمالاً'}</span><span>{b.specialty_code} · {b.qualification_code}</span></div>
   <p><ClipboardCheck size={14}/> {b.status==='draft'?'بانتظار إعداد المحتوى ومراجعته؛ لا يمكن نشر هذه الدفعة حالياً.':'حالة الدفعة مسجلة في قاعدة التأليف المعزولة.'}</p>
  </article>)}</div>}
 </section>
}
