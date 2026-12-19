import { useCallback, useEffect, useState } from 'react'

type Props = { supabase: any }

const statusLabels: Record<string,string> = {
  awaiting_execution_approval: 'بانتظار موافقة بدء المعالجة',
  ai_processing: 'جارٍ التحليل الذكي',
  awaiting_publish_approval: 'بانتظار موافقة النشر الثانية',
  published: 'تم التطبيق مع انتظار مراجعة الخبير',
  failed: 'تعذر التحليل',
  rejected: 'مرفوض',
}

export default function AdminExamReviewCenter({ supabase }: Props) {
  const [templates,setTemplates] = useState<any[]>([])
  const [rows,setRows] = useState<any[]>([])
  const [templateId,setTemplateId] = useState('')
  const [questionId,setQuestionId] = useState('')
  const [scope,setScope] = useState<'template'|'question'>('template')
  const [rating,setRating] = useState('4')
  const [note,setNote] = useState('')
  const [suggestion,setSuggestion] = useState('')
  const [busy,setBusy] = useState(false)
  const [notice,setNotice] = useState('')
  const [error,setError] = useState('')
  const [questions,setQuestions] = useState<any[]>([])
  const [expanded,setExpanded] = useState<string>('')

  const refresh = useCallback(async () => {
    if (!supabase) return
    setError('')
    const [t,w] = await Promise.all([
      supabase.from('exam_templates').select('id,title_ar,specialty_id,variant_number,difficulty_level,readiness_status,exam_specialties(name_ar)').order('title_ar'),
      supabase.rpc('get_exam_review_workflows'),
    ])
    if (t.error) setError('تعذر تحميل نماذج الاختبارات: '+t.error.message)
    else setTemplates(t.data||[])
    if (w.error) setError('تعذر تحميل سجل المعالجة: '+w.error.message)
    else setRows(w.data||[])
  },[supabase])

  useEffect(()=>{ void refresh() },[refresh])

  useEffect(()=>{
    if (!templateId || !supabase) { setQuestions([]); return }
    let active=true
    supabase.from('exam_template_questions')
      .select('question_id,display_order,exam_question_bank(id,question_text)')
      .eq('template_id',templateId).order('display_order')
      .then(({data,error}:any)=>{
        if (!active) return
        if (error) setError('تعذر تحميل أسئلة النموذج: '+error.message)
        else setQuestions((data||[]).map((x:any)=>({id:x.question_id,label:x.exam_question_bank?.question_text||x.question_id})))
      })
    return ()=>{active=false}
  },[templateId,supabase])

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy || !templateId || note.trim().length<5) return
    setBusy(true);setError('');setNotice('')
    const {data,error} = await supabase.rpc('submit_exam_review_note',{
      p_template_id:templateId,p_review_scope:scope,p_question_id:scope==='question'?questionId:null,
      p_rating:rating?Number(rating):null,p_note:note.trim(),p_suggested_change:suggestion.trim()||null,
    })
    if (error) setError('تعذر رفع الملاحظة: '+error.message)
    else {
      setNotice('تم تسجيل الملاحظة برقم مرجعي. يلزم اعتماد مدير المنصة قبل تشغيل الذكاء الاصطناعي.')
      setNote('');setSuggestion('')
      await refresh()
    }
    setBusy(false)
  }

  const approveExecution = async (id:string) => {
    if (!window.confirm('هل توافق على بدء تحليل الملاحظة بالذكاء الاصطناعي؟ لن يتم تعديل بنك الأسئلة الآن.')) return
    setBusy(true);setError('');setNotice('')
    const {error} = await supabase.rpc('approve_exam_review_execution',{p_workflow_id:id})
    if (error) {setError('تعذر تسجيل الموافقة: '+error.message);setBusy(false);return}
    const {data:{session}} = await supabase.auth.getSession()
    if (!session?.access_token) {setError('انتهت الجلسة. سجّل الدخول مجدداً.');setBusy(false);return}
    const response = await fetch('/api/admin-exam-review',{
      method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},
      body:JSON.stringify({workflowId:id}),
    })
    const payload = await response.json().catch(()=>({}))
    if (!response.ok) {
      await supabase.rpc('fail_exam_review_ai_analysis',{p_workflow_id:id,p_error:payload.error||'تعذر تشغيل خدمة الذكاء الاصطناعي.'})
      setError(payload.error||'تعذر تشغيل خدمة الذكاء الاصطناعي.')
    } else setNotice('اكتمل التحليل الذكي. أصبحت المقترحات بانتظار موافقة نشر مستقلة من مدير آخر.')
    await refresh();setBusy(false)
  }

  const approvePublish = async (id:string) => {
    if (!window.confirm('تأكيد النشر؟ سيتم تطبيق التعديلات المقترحة على أسئلة النموذج المحدد بعد التحقق من الصلاحيات، وستبقى الأسئلة بحالة تحتاج مراجعة خبير بشري.')) return
    setBusy(true);setError('');setNotice('')
    const {data,error} = await supabase.rpc('approve_exam_review_publish',{p_workflow_id:id})
    if (error) setError('لم يتم النشر: '+error.message)
    else setNotice('تم تطبيق '+(data?.updated_questions||0)+' تعديلات على بنك أسئلة المعاينة. الأسئلة ما زالت تحتاج اعتماد خبير بشري قبل تفعيلها.')
    await refresh();setBusy(false)
  }

  return <section className="ranking-workspace employee-workspace" dir="rtl">
    <div className="ranking-heading"><div><span className="eyebrow">مركز المعالجة الذكية</span><h2>مراجعة الاختبارات بموافقتين</h2><p>ترفع الملاحظة أولاً، ثم يوافق مدير معتمد على بدء التحليل، وبعد فحص المقترحات يوافق مدير آخر على تطبيقها. لا يجري أي تعديل على بنك الأسئلة قبل الموافقتين.</p></div><button type="button" className="secondary-btn" onClick={()=>void refresh()}>تحديث السجل</button></div>
    <div className="platform-settings-card">
      <h3>رفع ملاحظة جديدة</h3>
      <form className="platform-settings-fields" onSubmit={submit}>
        <label>نموذج الاختبار<select value={templateId} onChange={e=>{setTemplateId(e.target.value);setQuestionId('')}} required><option value="">اختر نموذجاً...</option>{templates.map(t=><option key={t.id} value={t.id}>{t.exam_specialties?.name_ar||'تخصص'} — {t.title_ar} · نموذج {t.variant_number??'—'}</option>)}</select></label>
        <label>نطاق المراجعة<select value={scope} onChange={e=>setScope(e.target.value as any)}><option value="template">النموذج كاملاً</option><option value="question">سؤال محدد</option></select></label>
        {scope==='question'&&<label>السؤال<select value={questionId} onChange={e=>setQuestionId(e.target.value)} required><option value="">اختر السؤال...</option>{questions.map(q=><option key={q.id} value={q.id}>{q.label.slice(0,100)}</option>)}</select></label>}
        <label>تقييم الجودة<select value={rating} onChange={e=>setRating(e.target.value)}><option value="">بدون تقييم رقمي</option><option value="1">1 - ضعيف جداً</option><option value="2">2 - ضعيف</option><option value="3">3 - متوسط</option><option value="4">4 - جيد</option><option value="5">5 - ممتاز</option></select></label>
        <label style={{gridColumn:'1/-1'}}>الملاحظة (إلزامي)<textarea rows={4} maxLength={5000} value={note} onChange={e=>setNote(e.target.value)} placeholder="اشرح المشكلة بدقة: تكرار الأسئلة، ضعف البدائل، خطأ الإجابة، مستوى الصعوبة، الوقت..." required minLength={5}/></label>
        <label style={{gridColumn:'1/-1'}}>التعديل المقترح<textarea rows={3} maxLength={5000} value={suggestion} onChange={e=>setSuggestion(e.target.value)} placeholder="ما التعديل المطلوب من فريق المعالجة؟"/></label>
        <button type="submit" className="primary-btn" disabled={busy||!templateId||note.trim().length<5}>{busy?'جارٍ رفع الملاحظة...':'رفع الملاحظة إلى مركز المعالجة'}</button>
      </form>
      {notice&&<p className="admin-health-note" role="status">{notice}</p>}
      {error&&<p className="setup-note" role="alert">{error}</p>}
    </div>
    <div className="platform-settings-card">
      <h3>سجل الموافقات والمعالجة</h3>
      {!rows.length?<p className="empty-answer">لا توجد ملاحظات حتى الآن.</p>:<div className="candidate-feedback-admin-list">
        {rows.map((r:any)=><article key={r.id}>
          <header><b>{r.note}</b><small>{new Date(r.created_at).toLocaleString('ar')}</small></header>
          <p>الحالة: <strong>{statusLabels[r.status]||r.status}</strong></p>
          <p>النموذج: {templates.find(t=>t.id===r.template_id)?.title_ar||r.template_id}</p>
          {r.suggested_change&&<p>التعديل المقترح: {r.suggested_change}</p>}
          {r.status==='awaiting_execution_approval'&&<button type="button" className="primary-btn" disabled={busy} onClick={()=>void approveExecution(r.id)}>موافقة مدير المنصة وبدء التحليل</button>}
          {r.status==='ai_processing'&&<p>تجري المعالجة أو تنتظر استجابة المزود.</p>}
          {r.ai_analysis&&<><button type="button" className="secondary-btn" onClick={()=>setExpanded(expanded===r.id?'':r.id)}>{expanded===r.id?'إخفاء':'عرض'} تقرير الذكاء الاصطناعي</button>
            {expanded===r.id&&<div style={{marginTop:12,padding:12,background:'#f5f7f5',borderRadius:10}}>
              <p><b>الملخص:</b> {r.ai_analysis.summary}</p><p><b>مستوى الخطورة:</b> {r.ai_analysis.risk_level}</p>
              <ul>{(r.ai_analysis.findings||[]).map((x:string,i:number)=><li key={i}>{x}</li>)}</ul>
              <p><b>التعديلات المقترحة:</b> {r.ai_analysis.question_patches?.length||0}</p>
              {(r.ai_analysis.question_patches||[]).map((p:any)=><div key={p.question_id} style={{borderTop:'1px solid #ddd',paddingTop:10,marginTop:10}}>
                <b>{p.question_text}</b><p>البدائل: {(p.options||[]).join(' | ')}</p><p>الإجابة الصحيحة: الخيار {Number(p.correct_option_index)+1}</p><small>{p.quality_notes}</small>
              </div>)}
            </div>}
          </>}
          {r.status==='awaiting_publish_approval'&&<button type="button" className="primary-btn" disabled={busy} onClick={()=>void approvePublish(r.id)}>موافقة مدير آخر وتطبيق التعديلات</button>}
          {r.status==='published'&&<p>تم تطبيق المقترحات بواسطة اعتمادين منفصلين. يلزم خبير بشري للتحقق من صحة الإجابات قبل تفعيل الأسئلة.</p>}
          {r.status==='failed'&&<p className="setup-note">تعذر التحليل: {r.error_message}</p>}
        </article>)}
      </div>}
    </div>
  </section>
}
