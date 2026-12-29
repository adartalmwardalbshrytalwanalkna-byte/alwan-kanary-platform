import { useEffect, useMemo, useRef, useState } from 'react'
import { BadgeCheck, Clock3, Filter, RefreshCw, Search, ShieldCheck, XCircle, Eye, CheckCircle2 } from 'lucide-react'
import { supabase } from './lib/supabase'

type Batch = {
  batch_id:string; specialty_code:string; specialty_name_ar:string; qualification_code:string
  qualification_name_ar:string; qualification_rank:number; model_number:number; status:string
  question_count:number; expected_question_count:number; created_at:string
}
type ApprovalState='approved'|'published'|'rejected'|'ready'|'incomplete'|'review'
type Question={question_id:string;question_order:number;question_text:string;options:any;correct_answer:string;explanation:string;difficulty_level:string;review_status:string}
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
 const [selected,setSelected]=useState<Batch|null>(null)
 const [questions,setQuestions]=useState<Question[]>([])
 const [detailLoading,setDetailLoading]=useState(false)
 const [reviewNote,setReviewNote]=useState('')
 const [decisionBusy,setDecisionBusy]=useState(false)
 const [detailError,setDetailError]=useState('')
 const refreshTimer=useRef<ReturnType<typeof setTimeout>|null>(null)
 const requestSeq=useRef(0)
 const openBatch=async(b:Batch)=>{
  const seq=++requestSeq.current;setSelected(b);setQuestions([]);setReviewNote('');setDetailError('');setDetailLoading(true)
  if(!supabase){setDetailError('اتصال قاعدة البيانات غير متاح.');setDetailLoading(false);return}
  const {data,error}=await supabase.rpc('admin_get_exam_authoring_batch_questions',{p_batch_id:b.batch_id})
  if(seq!==requestSeq.current)return
  if(error)setDetailError('تعذر تحميل تفاصيل الأسئلة: '+error.message);else setQuestions((data||[]) as Question[])
  setDetailLoading(false)
 }
 const submitDecision=async(decision:'approved'|'rejected')=>{
  if(!selected||!supabase||reviewNote.trim().length<5||(decision==='approved'&&questions.length!==50))return
  setDecisionBusy(true);setDetailError('')
  const {error}=await supabase.rpc('admin_review_exam_authoring_batch',{p_batch_id:selected.batch_id,p_decision:decision,p_note:reviewNote.trim()})
  if(error)setDetailError('لم يُسجل القرار: '+error.message)
  else{setSelected(null);await load()}
  setDecisionBusy(false)
 }
 const load=async()=>{
  if(!supabase){setError('اتصال قاعدة البيانات غير متاح.');setLoading(false);return}
  setLoading(true);setError('')
  const {data,error}=await supabase.rpc('admin_list_exam_authoring_batches')
  if(error){setRows([]);setError('تعذر تحميل سجل الاعتمادات البشرية: '+error.message)}
  else setRows((data||[]) as Batch[])
  setLoading(false)
 }
 useEffect(()=>{
  void load()
  if(!supabase)return
  const db=supabase
  const scheduleRefresh=()=>{if(refreshTimer.current)clearTimeout(refreshTimer.current);refreshTimer.current=setTimeout(()=>{void load()},350)}
  const channel=db.channel('human-approvals-live')
   .on('postgres_changes',{event:'*',schema:'exam_authoring',table:'model_batches'},scheduleRefresh)
   .on('postgres_changes',{event:'*',schema:'exam_authoring',table:'model_batch_questions'},scheduleRefresh)
   .subscribe()
  const handleQuickOpen=(event:Event)=>{const batch=(event as CustomEvent<Batch>).detail;if(batch?.batch_id)void openBatch(batch)}
  window.addEventListener('alwan:open-model-review',handleQuickOpen as EventListener)
  return ()=>{if(refreshTimer.current)clearTimeout(refreshTimer.current);window.removeEventListener('alwan:open-model-review',handleQuickOpen as EventListener);void db.removeChannel(channel)}
 },[])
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
    return <article className="build-center-workflow" key={b.batch_id} role="button" tabIndex={0} onClick={()=>void openBatch(b)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();void openBatch(b)}}} style={{cursor:"pointer"}}>
     <header><div><b>{b.specialty_name_ar}</b><small>{b.qualification_name_ar} · النموذج {b.model_number}</small></div>
      <span className={'build-center-status '+(state==='approved'||state==='published'?'done':state==='rejected'?'danger':state==='ready'||state==='review'?'review':'pending')}>{stateLabel[state]}</span>
     </header>
     <div className="build-center-result-counts"><span>{count} / {expected} سؤالاً</span><span><Eye size={14}/> فتح التفاصيل والقرار</span><span>{state==='approved'?<><BadgeCheck size={14}/> قرار اعتماد مسجل</>:state==='rejected'?<><XCircle size={14}/> قرار رفض مسجل</>:<><Clock3 size={14}/> لا يوجد اعتماد بشري نهائي</>}</span></div>
    </article>
   })}</div>}
  <p className="build-center-result-hint"><ShieldCheck size={15}/> افتح أي بطاقة لعرض أسباب حالتها والأسئلة. الاعتماد النهائي لا يتم إلا بعد مراجعتك وكتابة ملاحظة قرار.</p>
  {selected&&<div role="presentation" onClick={e=>{if(e.target===e.currentTarget)setSelected(null)}} style={{position:'fixed',inset:0,zIndex:10000,background:'rgba(7,25,20,.62)',display:'grid',placeItems:'center',padding:12}}>
   <section role="dialog" aria-modal="true" aria-label="تفاصيل النموذج وقرار الاعتماد" dir="rtl" style={{background:'#fff',color:'#173d32',width:'min(900px,100%)',maxHeight:'92vh',overflowY:'auto',borderRadius:18,padding:18,boxShadow:'0 20px 70px #0005'}}>
    <header style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'center',flexWrap:'wrap'}}><div><h3 style={{margin:'0 0 6px'}}>تفاصيل النموذج وقرار الاعتماد</h3><b>{selected.specialty_name_ar} · {selected.qualification_name_ar} · النموذج {selected.model_number}</b></div><button type="button" onClick={()=>setSelected(null)}>إغلاق ×</button></header>
    <div className="build-center-result-counts" style={{marginTop:12}}><span>{questions.length} / 50 سؤالاً</span><span>{stateLabel[classify(selected)]}</span><span>حالة قاعدة البيانات: {selected.status}</span></div>
    <div style={{background:'#f4f7f5',borderRadius:12,padding:12,margin:'12px 0'}}><b>سبب الحالة والإجراء المطلوب</b><p style={{marginBottom:0}}>{classify(selected)==='ready'?'اكتمل العدد المطلوب. النموذج بانتظار مراجعتك البشرية وقرارك النهائي.':classify(selected)==='incomplete'? `النموذج غير مكتمل: يحتوي ${questions.length} سؤالاً من أصل 50. يلزم استكمال ${Math.max(0,50-questions.length)} سؤالاً والتحقق من جودتها قبل الاعتماد.`:classify(selected)==='approved'?'سُجل اعتماد المدير لهذا النموذج بالفعل.':classify(selected)==='published'?'هذا النموذج منشور بالفعل.':classify(selected)==='review'?'النموذج ينتظر المراجعة البشرية؛ اقرأ الأسئلة ثم اكتب قرار المدير وملاحظته.':'النموذج مرفوض؛ راجع سجل القرار ولا تعِد اعتماده دون إجراء مراجعة موثق.'}</p></div>
    {detailError&&<p role="alert" style={{color:'#b42318'}}>{detailError}</p>}
    {detailLoading?<p>جارٍ تحميل الأسئلة...</p>:<div style={{display:'grid',gap:10}}>{questions.map(q=><article key={q.question_id} style={{border:'1px solid #dce6e1',borderRadius:12,padding:12}}><b>السؤال {q.question_order} · {q.difficulty_level}</b><p>{q.question_text}</p><ol>{(Array.isArray(q.options)?q.options:[]).map((o:any,i:number)=><li key={i} style={{fontWeight:String(o)===q.correct_answer?'bold':'normal'}}>{String(o)} {String(o)===q.correct_answer?'✓ الإجابة المسجلة':''}</li>)}</ol><small>التوضيح: {q.explanation}</small></article>)}</div>}
    {(classify(selected)==='ready'||classify(selected)==='review')&&<div style={{borderTop:'1px solid #dce6e1',marginTop:16,paddingTop:14}}><h4>قرار المدير النهائي</h4><label style={{display:'block'}}>ملاحظة المراجعة (مطلوبة، 5 أحرف على الأقل)<textarea value={reviewNote} onChange={e=>setReviewNote(e.target.value)} rows={3} style={{display:'block',width:'100%',marginTop:6,padding:10,borderRadius:10,border:'1px solid #bdcec5'}} placeholder="اكتب ملاحظة الاعتماد أو سبب الرفض..."/></label><div style={{display:'flex',gap:10,flexWrap:'wrap',marginTop:12}}><button type="button" disabled={decisionBusy||reviewNote.trim().length<5||questions.length!==50} onClick={()=>void submitDecision('approved')} style={{background:'#14513e',color:'#fff',padding:'11px 18px',border:0,borderRadius:10}}><CheckCircle2 size={16}/> اعتماد نهائي</button><button type="button" disabled={decisionBusy||reviewNote.trim().length<5} onClick={()=>void submitDecision('rejected')} style={{background:'#fff1f0',color:'#a12622',padding:'11px 18px',border:'1px solid #e8b7b4',borderRadius:10}}>رفض النموذج</button></div><small style={{display:'block',marginTop:8}}>يتحقق النظام من وجود 50 سؤالاً وصحة الخيارات والإجابات والتوضيحات قبل تسجيل القرار. الاعتماد لا يعني النشر للمتقدمين.</small></div>}
   </section>
  </div>}
 </section>
}
