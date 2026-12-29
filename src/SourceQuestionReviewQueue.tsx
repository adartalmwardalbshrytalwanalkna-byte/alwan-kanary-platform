import { useCallback, useEffect, useMemo, useState } from 'react'
import { CheckCircle2, ChevronRight, RefreshCw, ShieldCheck, XCircle } from 'lucide-react'
import { supabase } from './lib/supabase'

type Model={source_test_id:string;source_variant_group:string;source_variant_number:number;total_questions:number;mcq_questions:number;manual_questions:number;pending_questions:number;approved_questions:number;rejected_questions:number}
type Item={queue_id:string;source_question_id:string;question_text:string;question_type:string;options:any;correct_answer:any;points:number;time_limit_seconds:number;requires_manual_grading:boolean;grading_rubric:string|null;difficulty_level:string|null;review_status:string;admin_decision_note:string|null}
const names:Record<string,string>={accounting:'المحاسبة',food_technology:'التقنية الغذائية',quality:'مراقبة الجودة'}
const show=(v:any):string=>typeof v==='string'?v:Array.isArray(v)?v.map(show).join('، '):v&&typeof v==='object'?(v.text||v.label||JSON.stringify(v)):String(v??'—')
export default function SourceQuestionReviewQueue(){
 const [models,setModels]=useState<Model[]>([]),[items,setItems]=useState<Item[]>([])
 const [selected,setSelected]=useState<Model|null>(null),[note,setNote]=useState('')
 const [loading,setLoading]=useState(false),[busy,setBusy]=useState(''),[error,setError]=useState('')
 const load=useCallback(async()=>{if(!supabase)return;setLoading(true);setError('');const r=await supabase.rpc('admin_list_source_question_review_models');if(r.error)setError(r.error.message);else setModels((r.data||[]) as Model[]);setLoading(false)},[])
 useEffect(()=>{void load()},[load])
 const open=async(m:Model)=>{if(!supabase)return;setSelected(m);setItems([]);setNote('');setError('');setLoading(true);const r=await supabase.rpc('admin_get_source_question_review_items',{p_source_test_id:m.source_test_id});if(r.error)setError(r.error.message);else setItems((r.data||[]) as Item[]);setLoading(false)}
 const decide=async(item:Item,decision:'approved_by_admin'|'rejected_by_admin')=>{if(!supabase||note.trim().length<5)return;setBusy(item.queue_id);setError('');const r=await supabase.rpc('admin_decide_source_question_review',{p_queue_id:item.queue_id,p_decision:decision,p_note:note.trim()});if(r.error)setError(r.error.message);else{setItems(old=>old.map(x=>x.queue_id===item.queue_id?{...x,review_status:decision,admin_decision_note:note.trim()}:x));setNote('');await load()}setBusy('')}
 const pending=useMemo(()=>items.filter(x=>x.review_status==='pending_admin_review'),[items])
 return <section className="build-center-card" style={{marginBottom:18}}>
  <div className="build-center-card-title"><h3><ShieldCheck size={18}/> الاعتماد النهائي للأسئلة المرحلة — مراجعة المدير</h3><button type="button" disabled={loading} onClick={()=>void load()}><RefreshCw size={15}/> تحديث</button></div>
  <p>مصادر الأسئلة القديمة محفوظة في قائمة مستقلة. اختر نموذج المصدر لمراجعة الأسئلة وتسجيل قرارك. جميع الأسئلة غير مصنفة مؤهلياً حتى الآن؛ لا تُنقل إلى اختبارات المتقدمين ولا تُفعّل بمجرد مراجعتها هنا.</p>
  {error&&<p role="alert" className="build-center-error-text">{error}</p>}
  {!selected?<>{loading?<p>جارٍ تحميل قائمة المراجعة...</p>:<div className="build-center-workflow-list">{models.map(m=><article className="build-center-workflow" key={m.source_test_id}>
   <header><div><b>{names[m.source_variant_group]||m.source_variant_group} — النموذج {m.source_variant_number}</b><small>مصدر قديم · غير مصنف مؤهلياً</small></div><span className="build-center-status review">{m.pending_questions} بانتظار المراجعة</span></header>
   <div className="build-center-result-counts"><span>{m.total_questions} سؤال محفوظ</span><span>{m.mcq_questions} اختيار من متعدد</span><span>{m.manual_questions} يتطلب تصحيحاً يدوياً</span><span>{m.approved_questions} اعتمد</span><span>{m.rejected_questions} مرفوض</span></div>
   <footer><button type="button" onClick={()=>void open(m)}><ChevronRight size={15}/> فتح المراجعة التفصيلية</button></footer>
  </article>)}</div>}</>:<><header style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,flexWrap:'wrap'}}><div><h4>{names[selected.source_variant_group]||selected.source_variant_group} — النموذج {selected.source_variant_number}</h4><small>{pending.length} سؤال بانتظار قرارك من أصل {items.length}</small></div><button type="button" onClick={()=>setSelected(null)}>العودة للنماذج</button></header>
  {items.map((q,i)=><article key={q.queue_id} className="build-center-workflow" style={{marginTop:12}}>
   <header><b>السؤال {i+1}</b><span className="build-center-status">{q.review_status==='pending_admin_review'?'بانتظار قرارك':q.review_status==='approved_by_admin'?'معتمد من المدير':'مرفوض'}</span></header>
   <p><b>{q.question_text}</b></p>
   {Array.isArray(q.options)&&<ol>{q.options.map((o:any,j:number)=><li key={j}>{show(o)}</li>)}</ol>}
   <p><b>الإجابة المسجلة:</b> {show(q.correct_answer)} · <b>الوقت:</b> {q.time_limit_seconds??'—'} ثانية · <b>الصعوبة:</b> {q.difficulty_level||'غير محددة'}</p>
   {q.requires_manual_grading&&<p>هذا السؤال يتطلب تصحيحاً يدوياً، ولا يُحوّل إلى اختيار من متعدد.</p>}
   {q.grading_rubric&&<details><summary>معيار التصحيح</summary><p>{q.grading_rubric}</p></details>}
   {q.admin_decision_note&&<p><b>قرار سابق:</b> {q.admin_decision_note}</p>}
   {q.review_status==='pending_admin_review'&&<><label>ملاحظة قرار المدير<textarea rows={2} value={note} onChange={e=>setNote(e.target.value)} placeholder="سبب الاعتماد أو الرفض (5 أحرف على الأقل)"/></label><div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button type="button" disabled={!!busy||note.trim().length<5} onClick={()=>void decide(q,'approved_by_admin')}><CheckCircle2 size={15}/> اعتماد السؤال</button><button type="button" disabled={!!busy||note.trim().length<5} onClick={()=>void decide(q,'rejected_by_admin')}><XCircle size={15}/> رفض السؤال</button></div></>}
  </article>)}
  </>}
  <div className="build-center-security"><ShieldCheck size={17}/> الاعتماد هنا يسجل قرار المدير على السؤال في قائمة المراجعة فقط. لا ينشر نموذجاً ولا يفعّل اختباراً للمتقدمين.</div>
 </section>
}
