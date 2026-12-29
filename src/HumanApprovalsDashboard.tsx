import { useCallback, useEffect, useMemo, useState } from 'react'
import { RefreshCw, Search, ShieldCheck, CheckCircle2, XCircle, Eye } from 'lucide-react'
import { supabase } from './lib/supabase'

type Template={template_id:string;title_ar:string;specialty_id:string;specialty_name_ar:string;variant_number:number|null;readiness_status:string;is_active:boolean;question_count:number;created_at:string}
type Question={question_id:string;question_order:number;question_text:string;options:unknown;correct_option_index:number|null;explanation:string|null;difficulty:string}
const label=(s:string)=>s==='human_approved'?'معتمد بشرياً':s==='human_rejected'?'مرفوض بشرياً':s
export default function HumanApprovalsDashboard(){
 const [rows,setRows]=useState<Template[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState('')
 const [search,setSearch]=useState(''),[selected,setSelected]=useState<Template|null>(null),[questions,setQuestions]=useState<Question[]>([])
 const [note,setNote]=useState(''),[detailError,setDetailError]=useState(''),[busy,setBusy]=useState(false)
 const load=useCallback(async()=>{if(!supabase){setError('اتصال قاعدة البيانات غير متاح');setLoading(false);return}setLoading(true);const {data,error}=await supabase.rpc('admin_list_exam_template_reviews');if(error){setError(error.message);setRows([])}else{setError('');setRows((data||[]) as Template[])}setLoading(false)},[])
 const open=useCallback(async(t:Template)=>{setSelected(t);setQuestions([]);setNote('');setDetailError('');if(!supabase)return;const {data,error}=await supabase.rpc('admin_get_exam_template_review_questions',{p_template_id:t.template_id});if(error)setDetailError(error.message);else setQuestions((data||[]) as Question[])},[])
 const decide=async(decision:'approved'|'rejected')=>{if(!supabase||!selected||note.trim().length<5)return;setBusy(true);setDetailError('');const {data,error}=await supabase.rpc('admin_review_exam_template',{p_template_id:selected.template_id,p_decision:decision,p_note:note.trim()});if(error)setDetailError(error.message);else{setSelected(null);await load();if(data?.is_active!==false)setError('تنبيه: حالة التفعيل تغيرت خارج عملية المراجعة؛ يرجى فحص سجل النموذج.')}setBusy(false)}
 useEffect(()=>{\n  void load()\n  const handler=(event:Event)=>{const t=(event as CustomEvent<Template>).detail;if(t?.template_id)void open(t)}\n  window.addEventListener('alwan:open-template-review',handler)\n  return ()=>window.removeEventListener('alwan:open-template-review',handler)\n },[load,open])
 const visible=useMemo(()=>rows.filter(t=>[t.title_ar,t.specialty_name_ar,t.readiness_status].join(' ').toLowerCase().includes(search.toLowerCase())),[rows,search])
 return <section className="build-center-card human-approvals-dashboard" style={{marginBottom:20}}>
  <div className="build-center-card-title"><h3><ShieldCheck size={19}/> المراجعة البشرية لنماذج الاختبارات الفعلية</h3><button onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> تحديث</button></div>
  <p>تُقرأ النماذج من exam_templates وأسئلتها من exam_template_questions وبنك exam_question_bank. الاعتماد قرار مراجعة فقط ولا يفعّل النموذج أو ينشره للمتقدمين.</p>
  <label>بحث بالنموذج أو التخصص <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="اسم النموذج أو التخصص"/></label>
  {error&&<p role="alert" className="build-center-error-text">{error}</p>}
  {loading?<p>جارٍ التحميل...</p>:<div className="build-center-workflow-list">{visible.map(t=><article className="build-center-workflow" key={t.template_id}>
   <header><div><b>{t.title_ar}</b><small>{t.specialty_name_ar} · النسخة {t.variant_number??'—'}</small></div><span className="build-center-status">{label(t.readiness_status)}</span></header>
   <div className="build-center-result-counts"><span>{t.question_count}/50 سؤالاً</span><span>{t.is_active?'مفعّل حالياً':'غير مفعّل'}</span><button onClick={()=>void open(t)}><Eye size={14}/> مراجعة بشرية</button></div>
  </article>)}</div>}
  {selected&&<div style={{position:'fixed',inset:0,zIndex:10000,background:'#0009',display:'grid',placeItems:'center',padding:12}}><section role="dialog" aria-modal="true" dir="rtl" style={{background:'#fff',color:'#173d32',width:'min(900px,100%)',maxHeight:'92vh',overflowY:'auto',borderRadius:16,padding:18}}>
   <header style={{display:'flex',justifyContent:'space-between',gap:8}}><h3>{selected.title_ar}</h3><button onClick={()=>setSelected(null)}>إغلاق</button></header>
   <p>{questions.length}/50 سؤالاً · التفعيل الحالي: {selected.is_active?'مفعّل':'غير مفعّل'}</p>
   {detailError&&<p role="alert" style={{color:'#b42318'}}>{detailError}</p>}
   {questions.map((q,i)=><article key={q.question_id} style={{border:'1px solid #ddd',borderRadius:10,padding:12,margin:'10px 0'}}><b>السؤال {q.question_order||i+1}</b><p>{q.question_text}</p><ol>{(Array.isArray(q.options)?q.options:[]).map((o,ix)=><li key={ix} style={{fontWeight:ix===q.correct_option_index?'bold':'normal'}}>{String(o)} {ix===q.correct_option_index?'✓':''}</li>)}</ol><small>التفسير: {q.explanation||'غير متوفر'} · الصعوبة: {q.difficulty}</small></article>)}
   <label>ملاحظة المراجع (إلزامية)<textarea value={note} onChange={e=>setNote(e.target.value)} rows={3} style={{display:'block',width:'100%'}}/></label>
   <div style={{display:'flex',gap:10,marginTop:12}}><button disabled={busy||note.trim().length<5||questions.length!==50} onClick={()=>void decide('approved')}><CheckCircle2 size={16}/> اعتماد بشري</button><button disabled={busy||note.trim().length<5} onClick={()=>void decide('rejected')}><XCircle size={16}/> رفض</button></div>
   <small>الاعتماد يتطلب 50 سؤالاً صحيح البنية، ولا يغيّر is_active ولا ينشر النموذج.</small>
  </section></div>}
 </section>
}