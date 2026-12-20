import { useCallback,useEffect,useRef,useState } from 'react'
type Props={supabase:any}
const labels:Record<string,string>={awaiting_execution_approval:'بانتظار موافقة بدء التحليل',ai_processing:'جارٍ التحليل',awaiting_publish_approval:'بانتظار اعتماد مدير المنصة',published:'طُبقت المقترحات وتنتظر اعتماد مدير المنصة النهائي',human_approved:'اعتماد بشري نهائي من مدير المنصة',failed:'تعذر التحليل',rejected:'مرفوض'}
export default function AdminExamReviewCenter({supabase}:Props){
 const [tests,setTests]=useState<any[]>([]),[rows,setRows]=useState<any[]>([]),[questions,setQuestions]=useState<any[]>([]),[questionsLoading,setQuestionsLoading]=useState(false),[questionCount,setQuestionCount]=useState<number|null>(null)
 const [testId,setTestId]=useState(''),[questionId,setQuestionId]=useState(''),[scope,setScope]=useState<'model'|'question'>('model')
 const [rating,setRating]=useState('4'),[note,setNote]=useState(''),[suggestion,setSuggestion]=useState('')
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState(''),[expanded,setExpanded]=useState('')
 const autoStarted=useRef(new Set<string>())
 const refresh=useCallback(async()=>{
  if(!supabase)return
  const [t,w]=await Promise.all([
   supabase.from('tests').select('test_id,title,description,variant_group,variant_number,is_active').order('variant_group').order('variant_number'),
   supabase.rpc('get_admin_exam_ai_review_workflows')
  ])
  if(t.error)setError('تعذر تحميل النماذج: '+t.error.message);else setTests(t.data||[])
  if(w.error)setError('تعذر تحميل سجل المراجعة: '+w.error.message);else setRows(w.data||[])
 },[supabase])
 useEffect(()=>{void refresh()},[refresh])
 const autoProcess=useCallback(async(id:string)=>{
  if(autoStarted.current.has(id)||!supabase)return
  autoStarted.current.add(id);setNotice('وصلت ملاحظتك. بدأ تحليلها تلقائياً بالذكاء الاصطناعي...')
  const {error:approvalError}=await supabase.rpc('approve_admin_exam_ai_review_execution',{p_workflow_id:id})
  if(approvalError){setError('تعذر بدء المعالجة التلقائية: '+approvalError.message);autoStarted.current.delete(id);return}
  const {data:{session}}=await supabase.auth.getSession()
  if(!session?.access_token){setError('انتهت جلسة المدير؛ أعد تسجيل الدخول لبدء التحليل.');return}
  const response=await fetch('/api/admin-exam-review',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({workflowId:id})})
  const payload=await response.json().catch(()=>({}))
  if(!response.ok)setError(payload.error||'تعذر إكمال التحليل التلقائي.')
  else setNotice('اكتمل تحليل الملاحظة تلقائياً. تقرير التعديلات جاهز لمراجعتك واعتمادك النهائي.')
  await refresh()
 },[supabase,refresh])
 useEffect(()=>{
  for(const r of rows) if(r.status==='awaiting_execution_approval') void autoProcess(r.id)
 },[rows,autoProcess])
 useEffect(()=>{
  if(!supabase)return
  const channel=supabase.channel('admin-exam-ai-review-live')
   .on('postgres_changes',{event:'INSERT',schema:'public',table:'admin_exam_ai_review_workflows'},()=>{
    setNotice('وصلت ملاحظة إدارية جديدة إلى مركز المعالجة. راجع طلب الموافقة على بدء التحليل.')
    void refresh()
   })
   .subscribe()
  return()=>{void supabase.removeChannel(channel)}
 },[supabase,refresh])
 useEffect(()=>{
  if(!testId||!supabase){setQuestions([]);setQuestionCount(null);setQuestionsLoading(false);return}
  let active=true
  setQuestions([]);setQuestionCount(null);setQuestionsLoading(true);setError('')
  supabase.from('test_questions').select('id,question_text,question_type,options,correct_answer,points,time_limit_seconds,difficulty_level,is_active,ai_review_status,ai_review_notes',{count:'exact'}).eq('test_id',testId).order('sort_order').then(({data,error,count}:any)=>{
   if(!active)return
   if(error){setError('تعذر تحميل أسئلة النموذج: '+error.message);setQuestions([]);setQuestionCount(null)}
   else{setQuestions(data||[]);setQuestionCount(typeof count==='number'?count:(data||[]).length)}
   setQuestionsLoading(false)
  })
  return()=>{active=false}
 },[testId,supabase])
 const submit=async(e:React.FormEvent)=>{
  e.preventDefault();if(busy||!testId||note.trim().length<5)return
  setBusy(true);setError('');setNotice('')
  const {error}=await supabase.rpc('submit_admin_exam_ai_review',{p_test_id:testId,p_review_scope:scope,p_question_id:scope==='question'?questionId:null,p_rating:rating?Number(rating):null,p_note:note.trim(),p_suggested_change:suggestion.trim()||null})
  if(error)setError('تعذر رفع الملاحظة: '+error.message)
  else{setNotice('سُجلت الملاحظة. يلزم اعتماد مدير لبدء التحليل.');setNote('');setSuggestion('');await refresh()}
  setBusy(false)
 }
 const approveExecution=async(id:string)=>{
  if(!window.confirm('هل توافق على إرسال أسئلة هذا النموذج إلى خدمة الذكاء الاصطناعي للتحليل؟ لن تُطبق أي تغييرات الآن.'))return
  setBusy(true);setError('');setNotice('')
  const {error}=await supabase.rpc('approve_admin_exam_ai_review_execution',{p_workflow_id:id})
  if(error){setError(error.message);setBusy(false);return}
  const {data:{session}}=await supabase.auth.getSession()
  if(!session?.access_token){setError('انتهت جلسة الدخول.');setBusy(false);return}
  const response=await fetch('/api/admin-exam-review',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({workflowId:id})})
  const payload=await response.json().catch(()=>({}))
  if(!response.ok)setError(payload.error||'تعذر تشغيل التحليل.')
  else setNotice('اكتمل التحليل. المقترحات بانتظار مراجعتك واعتمادك بصفتك مدير المنصة.')
  await refresh();setBusy(false)
 }
 const approveHuman=async(id:string)=>{
  if(!window.confirm('هل تعتمد الأسئلة المعدلة اعتماداً بشرياً نهائياً بصفتك مدير المنصة الرسمي؟'))return
  setBusy(true);setError('');setNotice('')
  const {data,error}=await supabase.rpc('approve_admin_exam_ai_review_human',{p_workflow_id:id})
  if(error)setError('تعذر الاعتماد البشري النهائي: '+error.message);else setNotice('تم اعتماد '+(data?.approved_questions||0)+' سؤالاً اعتماداً بشرياً نهائياً من مدير المنصة.')
  await refresh();setBusy(false)
 }
 const approvePublish=async(id:string)=>{
  if(!window.confirm('تأكيد تطبيق المقترحات بصفتك مدير المنصة؟ ستبقى الأسئلة بحاجة لاعتماد خبير بشري قبل تفعيلها.'))return
  setBusy(true);setError('');setNotice('')
  const {data,error}=await supabase.rpc('approve_admin_exam_ai_review_publish',{p_workflow_id:id})
  if(error)setError('لم يتم التطبيق: '+error.message);else setNotice('تم تطبيق '+(data?.updated_questions||0)+' سؤال/أسئلة، وبقيت بحاجة لاعتماد خبير بشري.')
  await refresh();setBusy(false)
 }
 return <section className="ranking-workspace employee-workspace" dir="rtl">
  <div className="ranking-heading"><div><span className="eyebrow">مركز المعالجة الذكية الرسمي</span><h2>مراجعة الاختبارات بالذكاء الاصطناعي</h2><p>ملاحظة إدارية، ثم موافقة تشغيل، ثم مراجعة المقترحات واعتماد مدير المنصة نفسه. وأنت صاحب الاعتماد البشري النهائي الوحيد.</p></div><button className="secondary-btn" onClick={()=>void refresh()}>تحديث السجل</button></div>
  <div className="platform-settings-card"><h3>رفع ملاحظة جديدة</h3><form className="platform-settings-fields" onSubmit={submit}>
   <label>نموذج الاختبار<select required value={testId} onChange={e=>{setTestId(e.target.value);setQuestionId('')}}><option value="">اختر النموذج</option>{tests.map(t=><option key={t.test_id} value={t.test_id}>{t.title} · نموذج {t.variant_number??'—'} · {t.is_active?'مفعّل':'غير مفعّل'}</option>)}</select></label>
   <label>نطاق المراجعة<select value={scope} onChange={e=>setScope(e.target.value as any)}><option value="model">النموذج كاملاً</option><option value="question">سؤال محدد</option></select></label>
   {scope==='question'&&<label>السؤال<select required value={questionId} onChange={e=>setQuestionId(e.target.value)}><option value="">اختر السؤال</option>{questions.map(q=><option key={q.id} value={q.id}>{q.question_text.slice(0,110)}</option>)}</select></label>}
   <label>تقييم الجودة<select value={rating} onChange={e=>setRating(e.target.value)}><option value="">بدون تقييم</option>{[1,2,3,4,5].map(n=><option key={n} value={n}>{n}</option>)}</select></label>
   <label style={{gridColumn:'1/-1'}}>الملاحظة<textarea rows={4} maxLength={5000} required minLength={5} value={note} onChange={e=>setNote(e.target.value)} placeholder="حدد الخلل: تكرار، بدائل ضعيفة، إجابة خاطئة، صعوبة، زمن..."/></label>
   <label style={{gridColumn:'1/-1'}}>التعديل المطلوب (اختياري)<textarea rows={3} maxLength={5000} value={suggestion} onChange={e=>setSuggestion(e.target.value)}/></label>
   <button className="primary-btn" type="submit" disabled={busy||!testId||note.trim().length<5}>{busy?'جارٍ التسجيل...':'إرسال الملاحظة للمراجعة'}</button>
  </form></div>
  {testId&&<div className="platform-settings-card" style={{marginTop:16}}>
   <h3>معاينة النموذج قبل التقييم</h3>
   <p><b>{tests.find(t=>t.test_id===testId)?.title}</b> — {tests.find(t=>t.test_id===testId)?.is_active?'مفعّل للمتقدمين':'غير مفعّل للمتقدمين'} · عدد الأسئلة: {questionsLoading?'جارٍ التحميل…':(questionCount??questions.length)}</p>
   <p>{tests.find(t=>t.test_id===testId)?.description}</p>
   {questionsLoading?<p>جارٍ تحميل أسئلة النموذج والتحقق من عددها…</p>:!questions.length?<p>لا توجد أسئلة في هذا النموذج بعد اكتمال التحميل.</p>:questions.map((q:any,i:number)=><article key={q.id} style={{borderTop:'1px solid #ddd',padding:'12px 0'}}>
    <b>{i+1}. {q.question_text}</b>
    <p>النوع: {q.question_type||'—'} · الصعوبة: {q.difficulty_level||'—'} · الدرجة: {q.points??'—'} · الزمن: {q.time_limit_seconds??'—'} ثانية · الحالة: {q.is_active?'مفعّل':'غير مفعّل'}</p>
    {Array.isArray(q.options)&&<ol>{q.options.map((o:any,j:number)=><li key={j}>{typeof o==='string'?o:(o?.text||o?.label||JSON.stringify(o))}</li>)}</ol>}
    <p><b>الإجابة المسجلة:</b> {typeof q.correct_answer==='string'?q.correct_answer:JSON.stringify(q.correct_answer??'—')}</p>
    {q.ai_review_notes&&<p><b>ملاحظات المراجعة السابقة:</b> {q.ai_review_notes}</p>}
   </article>)}
  </div>}
  {notice&&<p className="admin-health-note" role="status">{notice}</p>}{error&&<p className="setup-note" role="alert">{error}</p>}
  <div className="platform-settings-card"><h3>سجل الموافقات والتحليل</h3>{!rows.length?<p className="empty-answer">لا توجد ملاحظات بعد.</p>:<div className="candidate-feedback-admin-list">{rows.map(r=><article key={r.id}>
   <header><b>{r.note}</b><small>{new Date(r.created_at).toLocaleString('ar')}</small></header>
   <p>النموذج: {tests.find(t=>t.test_id===r.test_id)?.title||r.test_id}</p><p>الحالة: <b>{labels[r.status]||r.status}</b></p>
   {r.status==='awaiting_execution_approval'&&<button className="primary-btn" disabled={busy} onClick={()=>void approveExecution(r.id)}>موافقة وبدء تحليل الذكاء الاصطناعي</button>}
   {r.status==='ai_processing'&&<p>الطلب قيد التحليل.</p>}
   {r.ai_analysis&&<><button className="secondary-btn" onClick={()=>setExpanded(expanded===r.id?'':r.id)}>{expanded===r.id?'إخفاء':'عرض'} تقرير التحليل</button>{expanded===r.id&&<div style={{marginTop:12,padding:12,background:'#f5f7f5',borderRadius:10}}>
    <p><b>الملخص:</b> {r.ai_analysis.summary}</p><p><b>مستوى المخاطر:</b> {r.ai_analysis.risk_level}</p><ul>{(r.ai_analysis.findings||[]).map((f:string,i:number)=><li key={i}>{f}</li>)}</ul>
    {(r.ai_analysis.question_patches||[]).map((p:any)=><div key={p.question_id} style={{borderTop:'1px solid #ddd',paddingTop:10,marginTop:10}}><b>{p.question_text}</b><p>الخيارات: {(p.options||[]).map((x:any)=>typeof x==='string'?x:JSON.stringify(x)).join(' | ')}</p><p>الإجابة الصحيحة: {typeof p.correct_answer==='string'?p.correct_answer:JSON.stringify(p.correct_answer)}</p><small>{p.quality_notes}</small></div>)}
   </div>}</>}
   {r.status==='awaiting_publish_approval'&&<button className="primary-btn" disabled={busy} onClick={()=>void approvePublish(r.id)}>اعتماد مدير المنصة وتطبيق المقترحات</button>}
   {r.status==='published'&&<><p>طُبقت المقترحات، والأسئلة بانتظار اعتمادك البشري النهائي.</p><button className="primary-btn" disabled={busy} onClick={()=>void approveHuman(r.id)}>اعتماد بشري نهائي من مدير المنصة</button></>}
    {r.status==='human_approved'&&<p>تم اعتماد الأسئلة بشرياً اعتماداً نهائياً من مدير المنصة.</p>}
   {r.status==='failed'&&<p className="setup-note">{r.error_message}</p>}
  </article>)}</div>}</div>
 </section>
}
