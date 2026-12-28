import { useEffect, useState } from 'react'
import { ClipboardList, RefreshCw, AlertTriangle } from 'lucide-react'
import { supabase } from './lib/supabase'

type Proposal={proposal_id:string;specialty_code:string;specialty_name_ar:string;proposed_qualification_codes:string[];rationale:string;canonical_specialty_code:string|null;proposal_status:string}
const labels:Record<string,string>={secondary:'الثانوية العامة',diploma:'الدبلوم',bachelor:'البكالوريوس',master:'الماجستير',doctorate:'الدكتوراه'}
export default function ExamEligibilityReview(){
 const [items,setItems]=useState<Proposal[]>([]),[busy,setBusy]=useState(true),[error,setError]=useState('')
 const load=async()=>{if(!supabase){setError('اتصال قاعدة البيانات غير متاح');setBusy(false);return}
  setBusy(true);setError('')
  const {data,error}=await supabase.rpc('admin_list_exam_eligibility_proposals')
  if(error){setItems([]);setError('تعذر تحميل مقترحات الأهلية: '+error.message)}else setItems((data||[]) as Proposal[])
  setBusy(false)
 }
 useEffect(()=>{void load()},[])
 return <section className="build-center-card" style={{marginBottom:18}}>
  <div className="build-center-card-title"><h3><ClipboardList size={18}/> مراجعة أهلية المؤهلات للتخصصات</h3><button type="button" onClick={()=>void load()} disabled={busy}><RefreshCw size={15}/> تحديث</button></div>
  <p>هذه مقترحات أولية مبنية على طبيعة المهام. لا تغيّر أهلية التسجيل أو تنشئ اختبارات قبل اعتماد مدير المنصة.</p>
  <div className="build-center-result-counts"><span>{items.length} تخصصاً بانتظار المراجعة</span><span>{items.filter(x=>x.canonical_specialty_code!==x.specialty_code).length} سجلات تحتاج توحيداً</span></div>
  {error&&<p className="build-center-error-text" role="alert">{error}</p>}
  {busy?<p className="build-center-empty">جارٍ تحميل المصفوفة...</p>:items.map(x=><article className="build-center-workflow" key={x.proposal_id}>
   <header><div><b>{x.specialty_name_ar}</b><small>{x.specialty_code}</small></div><span className="build-center-status pending">بانتظار مراجعة المدير</span></header>
   <p><b>المؤهلات المقترحة:</b> {(x.proposed_qualification_codes||[]).map(v=>labels[v]||v).join('، ')}</p>
   <p>{x.rationale}</p>
   {x.canonical_specialty_code&&x.canonical_specialty_code!==x.specialty_code&&<p><AlertTriangle size={14}/> مقترح التوحيد تحت: {x.canonical_specialty_code}</p>}
  </article>)}
 </section>
}
