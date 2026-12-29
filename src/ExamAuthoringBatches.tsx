import { useCallback, useEffect, useMemo, useState } from 'react'
import { RefreshCw, Layers3, ClipboardCheck, Eye, ShieldCheck, CheckCircle2, XCircle } from 'lucide-react'
import { supabase } from './lib/supabase'

type Batch={
 batch_id:string; specialty_code:string; specialty_name_ar:string; qualification_code:string
 qualification_name_ar:string; qualification_rank:number; model_number:number; status:string
 question_count:number; expected_question_count:number; created_at:string
}
type Question={question_id:string;question_order:number;question_text:string;options:any;correct_answer:string;explanation:string;difficulty_level:string;review_status:string;review_note:string}
type Audit={batch_id:string;decision:string;note:string;created_at:string;question_count:number}
type FinalAudit={batch_id:string;approved_at:string;note:string;approved_by:string}
const statusLabels:Record<string,string>={draft:'مسودة',ai_review:'مراجعة الذكاء الاصطناعي',human_review:'بانتظار المراجعة البشرية',approved:'معتمد بشرياً',published:'منشور',rejected:'مرفوض بشرياً'}
export default function ExamAuthoringBatches(){
 const [rows,setRows]=useState<Batch[]>([]),[audits,setAudits]=useState<Audit[]>([]),[finalAudits,setFinalAudits]=useState<FinalAudit[]>([])
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[filter,setFilter]=useState('approved')
 const [selected,setSelected]=useState<Batch|null>(null),[questions,setQuestions]=useState<Question[]>([])
 const [note,setNote]=useState(''),[finalNote,setFinalNote]=useState(''),[detailError,setDetailError]=useState(''),[busy,setBusy]=useState(false)
 const load=useCallback(async()=>{
  if(!supabase){setError('اتصال قاعدة البيانات غير متاح');setLoading(false);return}
  setLoading(true)
  const [b,a,fa]=await Promise.all([
   supabase.rpc('admin_list_exam_authoring_batches'),
   supabase.from('human_approval_audit').select('batch_id,decision,note,created_at,question_count').order('created_at',{ascending:false}).limit(100),
   supabase.rpc('admin_list_exam_authoring_final_approvals')
  ])
  if(b.error){setError(b.error.message);setRows([])}else{setError('');setRows((b.data||[]) as Batch[])}
  if(!a.error)setAudits((a.data||[]) as Audit[])
  if(!fa.error)setFinalAudits((fa.data||[]) as FinalAudit[])
  setLoading(false)
 },[])
 useEffect(()=>{void load()},[load])
 const open=async(batch:Batch)=>{
  setSelected(batch);setQuestions([]);setNote('');setDetailError('')
  if(!supabase)return
  const {data,error}=await supabase.rpc('admin_get_batch_questions',{p_batch:batch.batch_id})
  if(error)setDetailError(error.message);else setQuestions((data||[]) as Question[])
 }
 const decide=async(decision:'approved'|'rejected')=>{
  if(!supabase||!selected||note.trim().length<5)return
  setBusy(true);setDetailError('')
  const {data,error}=await supabase.rpc('admin_review_exam_authoring_batch',{p_batch_id:selected.batch_id,p_decision:decision,p_note:note.trim()})
  if(error)setDetailError(error.message)
  else{setSelected(null);await load();if(data?.success!==true)setDetailError('لم يؤكد النظام تسجيل القرار.')}
  setBusy(false)
 }
 const finalApprovedIds=new Set(finalAudits.map(x=>x.batch_id))
 const finalize=async()=>{if(!supabase||!selected||finalNote.trim().length<5)return;setBusy(true);setDetailError('');const {data,error}=await supabase.rpc('admin_final_approve_exam_authoring_batch',{p_batch_id:selected.batch_id,p_note:finalNote.trim()});if(error)setDetailError(error.message);else if(data?.success===true){setFinalNote('');await load()}else setDetailError('لم يؤكد النظام تسجيل الاعتماد النهائي.');setBusy(false)}
 const reviewableRows=rows.filter(x=>Number(x.question_count)===50 && ['human_review','approved','published','rejected'].includes(x.status))
 const visible=useMemo(()=>filter==='all'?reviewableRows:reviewableRows.filter(x=>x.status===filter),[reviewableRows,filter])
 const complete=rows.filter(x=>Number(x.question_count)===50).length
 const awaitingHuman=rows.filter(x=>Number(x.question_count)===50&&x.status==='human_review').length
 const groups=new Set(rows.map(x=>x.specialty_code+'|'+x.qualification_code)).size
 const approved=rows.filter(x=>x.status==='approved').length
 const rejected=rows.filter(x=>x.status==='rejected').length
 return <section className="build-center-card" style={{marginBottom:18}}>
  <div className="build-center-card-title"><h3><Layers3 size={18}/> صلاحيات المراجعة والاعتماد البشري — نماذج التأليف</h3><button type="button" onClick={()=>void load()} disabled={loading}><RefreshCw size={15}/> تحديث البيانات</button></div>
  <p>لوحة مرتبطة مباشرة ببنك التأليف في قاعدة البيانات الرسمية. تعرض النماذج الستة الحالية لكل تركيبة مؤهل وتخصص، وعدد الأسئلة وسجل قرارات المراجعة. لا تظهر هنا إلا الدفعات المكتملة ذات القرار البشري أو المنتظرة له؛ الدفعات الناقصة مستبعدة. الاعتماد لا ينشر النموذج ولا يفعّله للمتقدمين.</p>
  <div className="build-center-result-counts"><span>{rows.length} دفعة تأليف</span><span>{groups} تركيبة تخصص ومؤهل</span><span>{complete} دفعة مكتملة (50 سؤالاً)</span><span>{awaitingHuman} بانتظار المراجعة البشرية</span><span>{approved} معتمد بشرياً</span><span>{rejected} مرفوضة</span><span>{audits.length} سجل قرار ظاهر</span></div>
  <label>تصفية الحالة <select value={filter} onChange={e=>setFilter(e.target.value)}><option value="approved">اجتاز المراجعة البشرية — الاعتماد النهائي</option><option value="human_review">بانتظار المراجعة البشرية</option><option value="published">منشور سابقاً</option><option value="rejected">مرفوض سابقاً</option><option value="all">كل النماذج المكتملة فقط</option></select></label>
  {error&&<p role="alert" className="build-center-error-text">تعذر تحميل بيانات المراجعة: {error}</p>}
  {loading?<p>جارٍ التحميل...</p>:visible.length===0?<p className="build-center-empty-state">لا توجد حالياً دفعات مكتملة بحالة «بانتظار المراجعة البشرية». النماذج غير المكتملة مستبعدة من هذه القائمة تلقائياً.</p>:<div className="build-center-workflow-list">{visible.map(b=><article className="build-center-workflow" key={b.batch_id}>
   <header><div><b>{b.specialty_name_ar}</b><small>المؤهل: {b.qualification_name_ar} · النموذج {b.model_number} من 6</small></div><span className="build-center-status">{statusLabels[b.status]||b.status}</span></header>
   <div className="build-center-result-counts"><span>{b.question_count}/50 سؤالاً</span><span>{b.question_count===50?'اكتمل العدد':'يحتاج استكمالاً'}</span>{finalApprovedIds.has(b.batch_id)&&<span>اعتماد نهائي مسجل</span>}<span>{b.specialty_code} · {b.qualification_code}</span></div>
   <p><ClipboardCheck size={14}/> {b.status==='draft'?'بانتظار إعداد المحتوى ومراجعته.':b.status==='approved'?'صدر قرار اعتماد محفوظ في سجل المراجعة البشرية.':b.status==='rejected'?'سُجل قرار رفض ويحتاج المحتوى إلى معالجة.':'حالة الدفعة محفوظة في قاعدة التأليف.'}</p>
   <footer><button type="button" onClick={()=>void open(b)}><Eye size={14}/> عرض الأسئلة وسجل المراجعة</button>{b.question_count===50&&!['approved','published','rejected'].includes(b.status)&&<button type="button" onClick={()=>void open(b)}><ShieldCheck size={14}/> فتح المراجعة والاعتماد</button>}</footer>
  </article>)}</div>}
  {audits.length>0&&<details style={{marginTop:14}}><summary>سجل قرارات الاعتماد البشري ({audits.length})</summary><div className="build-center-workflow-list">{audits.map((a,i)=><article className="build-center-workflow" key={a.batch_id+'-'+a.created_at+'-'+i}><header><b>{a.decision==='approved'?'اعتماد بشري':'رفض بشري'}</b><small>{new Date(a.created_at).toLocaleString('ar')}</small></header><p>{a.note}</p><small>{a.question_count} سؤالاً · رقم الدفعة: {a.batch_id}</small></article>)}</div></details>}
  {selected&&<div style={{position:'fixed',inset:0,zIndex:10000,background:'#0009',display:'grid',placeItems:'center',padding:12}}><section role="dialog" aria-modal="true" dir="rtl" style={{background:'#fff',color:'#173d32',width:'min(960px,100%)',maxHeight:'92vh',overflowY:'auto',borderRadius:16,padding:18}}>
   <header style={{display:'flex',justifyContent:'space-between',gap:8}}><div><h3>{selected.specialty_name_ar} — {selected.qualification_name_ar} — النموذج {selected.model_number}</h3><p>{questions.length}/50 سؤالاً</p></div><button type="button" onClick={()=>setSelected(null)}>إغلاق</button></header>
   {detailError&&<p role="alert" style={{color:'#b42318'}}>{detailError}</p>}
   {questions.map((q,i)=><article key={q.question_id} style={{border:'1px solid #ddd',borderRadius:10,padding:12,margin:'10px 0'}}><header><b>السؤال {q.question_order||i+1}</b><small>{q.difficulty_level||'مستوى غير محدد'} · {q.review_status}</small></header><p>{q.question_text}</p><ol>{(Array.isArray(q.options)?q.options:[]).map((o:any,ix:number)=><li key={ix} style={{fontWeight:String(o)===String(q.correct_answer)?'bold':'normal'}}>{typeof o==='string'?o:JSON.stringify(o)} {String(o)===String(q.correct_answer)?'✓ الإجابة المسجلة':''}</li>)}</ol><p><b>التفسير:</b> {q.explanation||'غير متوفر'}</p>{q.review_note&&<p><b>ملاحظة سابقة:</b> {q.review_note}</p>}</article>)}
   {selected.question_count===50&&!['approved','published','rejected'].includes(selected.status)&&<><label>ملاحظة المراجع البشري (إلزامية)<textarea value={note} onChange={e=>setNote(e.target.value)} rows={3} style={{display:'block',width:'100%'}} placeholder="اكتب نتيجة المراجعة أو سبب الرفض، خمس خانات على الأقل."/></label><div style={{display:'flex',gap:10,marginTop:12,flexWrap:'wrap'}}><button type="button" disabled={busy||note.trim().length<5||questions.length!==50} onClick={()=>void decide('approved')}><CheckCircle2 size={16}/> اعتماد بشري</button><button type="button" disabled={busy||note.trim().length<5} onClick={()=>void decide('rejected')}><XCircle size={16}/> رفض بشري</button></div><small>يتحقق الخادم من وجود 50 سؤالاً واكتمال الخيارات والإجابة والتفسير قبل تسجيل القرار.</small></>}
   {['approved','published','rejected'].includes(selected.status)&&<p>هذه الدفعة لها قرار المراجعة البشرية. الاعتماد النهائي منفصل ولا ينشر النموذج للمتقدمين.</p>}{selected.status==='approved'&&!finalApprovedIds.has(selected.batch_id)&&<section style={{border:'1px solid #16835d',borderRadius:10,padding:12,marginTop:14}}><h4>الاعتماد النهائي للنموذج ككل</h4><p>لا يظهر هذا الإجراء إلا بعد اجتياز المراجعة البشرية. يتحقق الخادم من 50 سؤالاً، واعتماد كل سؤال، والخيارات والإجابة والتفسير وعدم التكرار. لا يؤدي الاعتماد إلى نشر الاختبار.</p><label>ملاحظة الاعتماد النهائي<textarea value={finalNote} onChange={e=>setFinalNote(e.target.value)} rows={3} style={{display:'block',width:'100%'}} placeholder="أسباب الاعتماد النهائي وملاحظاته (5 أحرف على الأقل)"/></label><button type="button" disabled={busy||finalNote.trim().length<5||questions.length!==50} onClick={()=>void finalize()}><ShieldCheck size={16}/> اعتماد نهائي للنموذج ككل</button></section>}{finalApprovedIds.has(selected.batch_id)&&<p><CheckCircle2 size={16}/> تم تسجيل الاعتماد النهائي في {new Date(finalAudits.find(x=>x.batch_id===selected.batch_id)!.approved_at).toLocaleString('ar')}، ولم يتم نشر النموذج.</p>}
  </section></div>}
 </section>
}
