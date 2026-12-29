import { useEffect, useMemo, useState } from 'react'
import { RefreshCw, Layers3, ClipboardCheck } from 'lucide-react'
import { supabase } from './lib/supabase'

type Template={template_id:string;title_ar:string;specialty_name_ar:string;variant_number:number|null;readiness_status:string;is_active:boolean;question_count:number;created_at:string}
export default function ExamAuthoringBatches(){
 const [rows,setRows]=useState<Template[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[filter,setFilter]=useState('all')
 const load=async()=>{if(!supabase){setError('اتصال قاعدة البيانات غير متاح');setLoading(false);return}setLoading(true);const {data,error}=await supabase.rpc('admin_list_exam_template_reviews');if(error){setError(error.message);setRows([])}else{setError('');setRows((data||[]) as Template[])}setLoading(false)}
 useEffect(()=>{void load()},[])
 const visible=useMemo(()=>filter==='all'?rows:rows.filter(t=>t.readiness_status===filter),[rows,filter])
 const complete=rows.filter(t=>Number(t.question_count)===50).length
 return <section className="build-center-card" style={{marginBottom:18}}>
  <div className="build-center-card-title"><h3><Layers3 size={18}/> نماذج الاختبارات الفعلية</h3><button onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> تحديث</button></div>
  <p>مصدر البيانات هو جداول الاختبارات الفعلية. كل نموذج يحتاج 50 سؤالاً بالضبط قبل الاعتماد البشري، والاعتماد لا ينشره تلقائياً.</p>
  <div className="build-center-result-counts"><span>{rows.length} نموذجاً</span><span>{complete} نموذجاً بعدد 50 سؤالاً</span></div>
  <label>تصفية الحالة <select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">الكل</option><option value="draft">مسودة</option><option value="content_review">مراجعة المحتوى</option><option value="human_approved">معتمد بشرياً</option><option value="human_rejected">مرفوض بشرياً</option></select></label>
  {error&&<p role="alert" className="build-center-error-text">{error}</p>}
  {loading?<p>جارٍ التحميل...</p>:<div className="build-center-workflow-list">{visible.map(t=><article className="build-center-workflow" key={t.template_id}><header><div><b>{t.title_ar}</b><small>{t.specialty_name_ar} · النسخة {t.variant_number??'—'}</small></div><span className="build-center-status">{t.readiness_status}</span></header><div className="build-center-result-counts"><span>{t.question_count}/50 سؤالاً</span><span>{t.is_active?'مفعّل':'غير مفعّل'}</span><button onClick={()=>window.dispatchEvent(new CustomEvent('alwan:open-template-review',{detail:t}))}><ClipboardCheck size={15}/> فتح المراجعة البشرية</button></div></article>)}</div>}
 </section>
}