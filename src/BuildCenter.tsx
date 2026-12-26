import { useEffect, useMemo, useState } from 'react'
import { AlertCircle, CheckCircle2, FileText, Filter, RefreshCw, Search, Send, ShieldCheck, Sparkles, Upload, X, Eye, BookOpen, Clock3, ListChecks } from 'lucide-react'
import { supabase } from './lib/supabase'
import './BuildCenter.css'

type Workflow = {
  id: string; test_id: string; question_id: string | null; review_scope: string; rating: number | null
  note: string; suggested_change: string | null; status: string; created_at: string
  ai_model?: string | null; ai_analysis?: any; error_message?: string | null
  execution_approved_at?: string | null; publish_approved_at?: string | null; published_at?: string | null
}
type Attachment = { id: string; workflow_id: string; file_name: string; file_path: string; mime_type: string | null; size_bytes: number | null; created_at: string }
type AuditSnapshot = { id:string; workflow_id:string; question_id:string; before_snapshot:any; after_snapshot:any; approved_by:string|null; created_at:string }

const statusLabels: Record<string,string> = {
  awaiting_execution_approval:'بانتظار اعتماد بدء المعالجة', ai_processing:'قيد المعالجة بالذكاء الاصطناعي',
  awaiting_publish_approval:'بانتظار اعتماد النشر', published:'بانتظار الاعتماد البشري النهائي',
  human_approved:'معتمد بشرياً', ai_reviewed_no_changes:'اكتملت المعالجة دون تعديلات', rejected:'مرفوض', failed:'تعذرت المعالجة'
}
const statusClass: Record<string,string> = {
  awaiting_execution_approval:'pending', ai_processing:'processing', awaiting_publish_approval:'pending',
  published:'review', human_approved:'done', ai_reviewed_no_changes:'done', rejected:'danger', failed:'danger'
}
const fileLimit = 25 * 1024 * 1024

const specialtyLabels:Record<string,string> = {
  administrative_correspondence:'المراسلات الإدارية والترجمة التجارية',accounting:'المحاسبة',business_admin:'إدارة الأعمال',data_entry:'إدخال البيانات',drivers:'القيادة',
  electrical_maintenance:'الصيانة الكهربائية',financial_audit:'التدقيق المالي',food_technology:'الجودة والكيمياء والهندسة الغذائية',
  forklift:'تشغيل الرافعات الشوكية',human_resources:'الموارد البشرية',hvac_refrigeration:'التكييف والتبريد',
  industrial_control:'التحكم الصناعي',industrial_security:'الأمن الصناعي',industrial_security_v2:'الأمن الصناعي',
  it_networks:'تقنية المعلومات والشبكات',it_specialist_v1:'مختص تقنية المعلومات',legal:'القانون',
  machine_operators:'تشغيل المكائن',mechanical_maintenance:'الصيانة الميكانيكية',mechatronics:'الميكاترونكس',
  production:'الإنتاج',quality:'مراقبة الجودة',sales:'المبيعات',security_guard:'حراسة البوابات',
  security_guard_v2:'حراسة البوابات',supervision_control:'الإشراف والرقابة',warehouse:'المخازن'
}
const specialtyName=(group:string,title='')=>specialtyLabels[group]||title.replace(/^اختبار القبول التخصصي\s*[–-]\s*/,'').replace(/^اختبار القبول الوظيفي\s*-\s*/,'').replace(/\s*[—-]\s*النموذج.*$/,'')||'تخصص غير مصنف'
const normalizeArabicSearch = (value:string) => value.toLocaleLowerCase('ar').normalize('NFKD').replace(/[\u064B-\u065F\u0670\u0640]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/ئ/g,'ي').replace(/ؤ/g,'و').trim()

export default function BuildCenter() {
  const [workflows,setWorkflows] = useState<Workflow[]>([])
  const [candidateFeedback,setCandidateFeedback] = useState<any[]>([])
  const [queueingFeedback,setQueueingFeedback] = useState('')
  const [tests,setTests] = useState<any[]>([])
  const [attachments,setAttachments] = useState<Record<string,Attachment[]>>({})
  const [auditSnapshots,setAuditSnapshots] = useState<Record<string,AuditSnapshot[]>>({})
  const [workflowQuestions,setWorkflowQuestions] = useState<Record<string,any>>({})
  const [modelApprovals,setModelApprovals] = useState<Record<string,any>>({})
  const [loading,setLoading] = useState(true)
  const [busy,setBusy] = useState(false)
  const [notice,setNotice] = useState('')
  const [error,setError] = useState('')
  const [query,setQuery] = useState('')
  const [statusFilter,setStatusFilter] = useState('all')
  const [scope,setScope] = useState('model')
  const [testId,setTestId] = useState('')
  const [questionId,setQuestionId] = useState('')
  const [rating,setRating] = useState('')
  const [note,setNote] = useState('')
  const [suggestion,setSuggestion] = useState('')
  const [files,setFiles] = useState<File[]>([])
  const [questions,setQuestions] = useState<any[]>([])
  const [questionSearch,setQuestionSearch] = useState('')
  const [questionNotes,setQuestionNotes] = useState<Record<string,string>>({})
  const [questionRecommendations,setQuestionRecommendations] = useState<Record<string,string>>({})
  const [questionFiles,setQuestionFiles] = useState<Record<string,File[]>>({})
  const [questionReviewBusy,setQuestionReviewBusy] = useState('')
  const [reviewSpecialty,setReviewSpecialty] = useState('')
  const [previewResultScope,setPreviewResultScope] = useState<'question'|'model'|'specialty'>('model')
  const [previewResultQuestionId,setPreviewResultQuestionId] = useState('')
  const [bankQuery,setBankQuery] = useState('')
  const [bankDraftQuery,setBankDraftQuery] = useState('')
  const [bankStatus,setBankStatus] = useState('all')
  const [specialtyFilter,setSpecialtyFilter] = useState('all')
  const [previewOpen,setPreviewOpen] = useState(false)
  const [previewLoading,setPreviewLoading] = useState(false)
  const [previewError,setPreviewError] = useState('')
  const [managerRole,setManagerRole] = useState('جارٍ التحقق')
  const [editingQuestionId,setEditingQuestionId] = useState('')
  const [editQuestionText,setEditQuestionText] = useState('')
  const [editOptions,setEditOptions] = useState('')
  const [editCorrectAnswer,setEditCorrectAnswer] = useState('')
  const [editPoints,setEditPoints] = useState('1')
  const [editTimeSeconds,setEditTimeSeconds] = useState('')
  const [editRubric,setEditRubric] = useState('')

  const load = async () => {
    if (!supabase) { setError('اتصال قاعدة البيانات غير متاح.'); setLoading(false); return }
    setLoading(true); setError('')
    const {data:authData,error:authError}=await supabase.auth.getUser()
    const currentUser=authData.user
    const role=currentUser?.app_metadata?.role||'غير محدد'
    setManagerRole(role)
    if(authError||!currentUser||role!=='admin') {
      setWorkflows([]); setTests([]); setModelApprovals({})
      setError('لا يمكن فتح مكتبة الاختبارات بهذا الحساب. يجب الدخول بحساب مدير المنصة الرسمي الذي يحمل صلاحية admin في بيانات app_metadata. الحساب الحالي: '+role+'. سجّل الخروج ثم ادخل بحساب المدير الصحيح.')
      setLoading(false); return
    }
    const [w,t,m,feedback] = await Promise.all([
      supabase.rpc('get_admin_exam_ai_review_workflows'),
      supabase.from('tests').select('test_id,title,variant_group,is_active').order('title'),
      supabase.from('admin_exam_model_human_approvals').select('id,test_id,decision,note,created_at').order('created_at',{ascending:false}),
      supabase.from('candidate_platform_feedback').select('id,created_at,experience_rating,feedback_type,difficulties,obstacles,suggestions,useful_features,additional_notes,specialty_label').order('created_at',{ascending:false}).limit(50)
    ])
    if (feedback.error) setError(old=>old || 'تعذر تحميل آراء المتقدمين: '+feedback.error.message)
    else setCandidateFeedback(feedback.data||[])
    if (w.error) setError('تعذر تحميل سجل المعالجة: '+w.error.message)
    else setWorkflows((w.data||[]) as Workflow[])
    if (t.error) setError(old=>old || 'تعذر تحميل نماذج الاختبارات: '+t.error.message)
    else { setTests(t.data||[]); if (!testId && t.data?.length) setTestId(t.data[0].test_id) }
    if (m.error) setError(old=>old || 'تعذر تحميل سجل الاعتمادات البشرية: '+m.error.message)
    if (!m.error) {
      const latest:Record<string,any>={}
      for (const approval of m.data||[]) if (!latest[approval.test_id]) latest[approval.test_id]=approval
      setModelApprovals(latest)
    }
    if (!w.error && w.data?.length) {
      const ids=(w.data as Workflow[]).map(x=>x.id)
      const a=await supabase.from('admin_exam_ai_review_attachments').select('*').in('workflow_id',ids).order('created_at',{ascending:false})
      if (!a.error) {
        const grouped:Record<string,Attachment[]>={}
        for (const item of (a.data||[]) as Attachment[]) (grouped[item.workflow_id] ||= []).push(item)
        setAttachments(grouped)
      }
      const audit=await supabase.from('admin_exam_ai_review_audit')
        .select('id,workflow_id,question_id,before_snapshot,after_snapshot,approved_by,created_at')
        .in('workflow_id',ids).order('created_at',{ascending:false})
      if (!audit.error) {
        const auditGrouped:Record<string,AuditSnapshot[]>={}
        for (const item of (audit.data||[]) as AuditSnapshot[]) (auditGrouped[item.workflow_id] ||= []).push(item)
        setAuditSnapshots(auditGrouped)
      }
      const patchIds=Array.from(new Set((w.data as Workflow[]).flatMap(item=>
        Array.isArray(item.ai_analysis?.question_patches)?item.ai_analysis.question_patches.map((patch:any)=>patch.question_id).filter(Boolean):[]
      )))
      if (patchIds.length) {
        const originals=await supabase.from('test_questions')
          .select('id,question_text,options,correct_answer,points,time_limit_seconds')
          .in('id',patchIds)
        if (!originals.error) {
          const originalMap:Record<string,any>={}
          for (const question of originals.data||[]) originalMap[question.id]=question
          setWorkflowQuestions(originalMap)
        }
      }
    }
    setLoading(false)
  }
  useEffect(()=>{ void load() },[])
  const fetchTestQuestions = async (id:string) => {
    if (!supabase || !id) { setQuestions([]); setPreviewLoading(false); return }
    setPreviewLoading(true); setPreviewError(''); setQuestions([])
    try {
      const {data,error:queryError}=await supabase.from('test_questions')
        .select('id,question_text,question_type,options,correct_answer,points,time_limit_seconds,difficulty_level,ai_review_status,ai_review_notes,is_active,requires_manual_grading,grading_rubric')
        .eq('test_id',id).order('sort_order')
      if (queryError) {
        setQuestions([])
        setPreviewError('تعذر تحميل أسئلة النموذج. تحقق من صلاحية حساب المدير: '+queryError.message)
      } else {
        setQuestions(data||[])
        if (!data?.length) setPreviewError('لا توجد أسئلة مسجلة لهذا النموذج حتى الآن.')
      }
    } catch (queryError:any) {
      setQuestions([])
      setPreviewError('حدث خطأ أثناء فتح الأسئلة: '+(queryError?.message||'خطأ غير معروف'))
    } finally {
      setPreviewLoading(false)
    }
  }
  useEffect(()=>{
    if (testId) void fetchTestQuestions(testId)
    else { setQuestions([]); setPreviewError(''); setPreviewLoading(false) }
  },[testId])

  useEffect(()=>{
    if (!previewOpen) return
    const previousOverflow=document.body.style.overflow
    document.body.style.overflow='hidden'
    return ()=>{ document.body.style.overflow=previousOverflow }
  },[previewOpen])


  const filtered = useMemo(()=>workflows.filter(w=>{
    const title=tests.find(t=>t.test_id===w.test_id)?.title||''
    const matchesText=!query.trim() || (w.note+' '+(w.suggested_change||'')+' '+title).toLocaleLowerCase('ar').includes(query.trim().toLocaleLowerCase('ar'))
    return matchesText && (statusFilter==='all'||w.status===statusFilter)
  }),[workflows,tests,query,statusFilter])
  const filteredTests = useMemo(()=>{
    const needle=normalizeArabicSearch(bankQuery)
    return tests.filter((test:any)=>{
      const title=normalizeArabicSearch(String(test.title||'')+' '+String(test.variant_group||'')+' '+specialtyName(String(test.variant_group||''),String(test.title||'')))
      const matchesText=!needle || title.includes(needle)
      const matchesStatus=bankStatus==='all' || (bankStatus==='active'?test.is_active===true:test.is_active!==true)
      const matchesSpecialty=specialtyFilter==='all'||test.variant_group===specialtyFilter
      return matchesText && matchesStatus && matchesSpecialty
    })
  },[tests,bankQuery,bankStatus,specialtyFilter])
  const selectedTest = tests.find((test:any)=>test.test_id===testId)
  const specialtyChoices = useMemo(()=>Array.from(new Set(tests.map((test:any)=>String(test.variant_group||'')).filter(Boolean))),[tests])
  const previewResultWorkflows = useMemo(()=>{
    const specialty=String(selectedTest?.variant_group||'')
    return workflows.filter(workflow=>{
      if(previewResultScope==='specialty') return !!specialty && tests.some((test:any)=>test.test_id===workflow.test_id&&test.variant_group===specialty)
      if(workflow.test_id!==testId) return false
      if(previewResultScope==='question') return !!previewResultQuestionId && workflow.review_scope==='question' && workflow.question_id===previewResultQuestionId
      return workflow.review_scope==='model' && !workflow.question_id
    })
  },[workflows,tests,selectedTest,testId,previewResultScope,previewResultQuestionId])
  const filteredPreviewQuestions = useMemo(()=>{
    const needle=normalizeArabicSearch(questionSearch)
    if(!needle) return questions
    return questions.filter((question:any,index:number)=>
      normalizeArabicSearch([index+1,question.question_text,question.difficulty_level,question.ai_review_status,...(Array.isArray(question.options)?question.options.map((o:any)=>typeof o==='string'?o:JSON.stringify(o)):[])].join(' ')).includes(needle)
    )
  },[questions,questionSearch])
  const submitBankSearch = () => setBankQuery(bankDraftQuery.trim())
  const clearBankSearch = () => { setBankDraftQuery(''); setBankQuery(''); setBankStatus('all'); setSpecialtyFilter('all') }
  const formatValue = (value:any):string => {
    if (value===null || value===undefined || value==='') return 'غير محدد'
    if (typeof value==='string') return value
    if (Array.isArray(value)) return value.map((item:any)=>typeof item==='string'?item:JSON.stringify(item)).join('، ')
    try { return JSON.stringify(value) } catch { return String(value) }
  }
  const openTestPreview = (id:string) => { setPreviewOpen(true); setPreviewError(''); setQuestions([]); setPreviewLoading(true); setEditingQuestionId(''); if (id===testId) void fetchTestQuestions(id); else setTestId(id) }
  const retryableFailed = useMemo(()=>workflows.filter(w=>w.status==='failed'&&!workflows.some(next=>
    next.id!==w.id&&next.test_id===w.test_id&&next.review_scope===w.review_scope&&next.question_id===w.question_id&&
    next.note===w.note&&next.suggested_change===w.suggested_change&&new Date(next.created_at)>new Date(w.created_at)
  )),[workflows])
  const counts = useMemo(()=>({
    total:workflows.length,
    waiting:workflows.filter(w=>w.status==='awaiting_execution_approval').length,
    processing:workflows.filter(w=>w.status==='ai_processing').length,
    awaitingApply:workflows.filter(w=>w.status==='awaiting_publish_approval').length,
    awaitingHuman:workflows.filter(w=>w.status==='published'||w.status==='ai_reviewed_no_changes').length,
    done:workflows.filter(w=>w.status==='human_approved').length,
    noChanges:workflows.filter(w=>w.status==='ai_reviewed_no_changes').length,
    failed:workflows.filter(w=>w.status==='failed').length
  }),[workflows])

  const requeueFailed = async () => {
    if(!supabase||busy||!retryableFailed.length)return
    if(!window.confirm('سيتم إنشاء طلب جديد لكل حالة فشل لم تتم إعادة جدولتها، مع الاحتفاظ بسجل الخطأ القديم. لن يبدأ استهلاك الذكاء الاصطناعي حتى تضغط زر بدء المعالجة. عدد الطلبات: '+retryableFailed.length+'. هل تريد المتابعة؟'))return
    setBusy(true);setError('');setNotice('جارٍ إعادة جدولة الحالات المتعثرة مع الاحتفاظ بتاريخها...')
    const failures:string[]=[];let created=0
    for(let i=0;i<retryableFailed.length;i+=5){
      const group=retryableFailed.slice(i,i+5)
      const results=await Promise.all(group.map(async w=>{
        const {data,error}=await supabase!.rpc('submit_admin_exam_ai_review',{
          p_test_id:w.test_id,p_review_scope:w.review_scope,p_question_id:w.question_id,
          p_rating:w.rating,p_note:w.note,p_suggested_change:w.suggested_change
        })
        if(error||!data?.workflow_id)return {ok:false as const,message:(tests.find((t:any)=>t.test_id===w.test_id)?.title||w.test_id)+': '+(error?.message||'تعذر إنشاء طلب إعادة المحاولة')}
        return {ok:true as const}
      }))
      for(const result of results){if(result.ok)created++;else failures.push(result.message)}
      setNotice('إعادة الجدولة: '+Math.min(i+group.length,retryableFailed.length)+' من '+retryableFailed.length+' · أُنشئ '+created+' · تعذر '+failures.length)
    }
    await load()
    setNotice('اكتملت إعادة الجدولة: '+created+' طلباً جديداً. الأخطاء السابقة محفوظة كسجل تاريخي. اضغط بدء المعالجة بعد تفعيل مزود الذكاء الاصطناعي.')
    if(failures.length)setError(failures.join(' | '))
    setBusy(false)
  }

  const runBatchAction = async (action:'process'|'apply'|'human') => {
    if (!supabase || busy) return
    const status = action==='process'?'awaiting_execution_approval':action==='apply'?'awaiting_publish_approval':'published'
    let targets = workflows.filter(w=>action==='human'?['published','ai_reviewed_no_changes'].includes(w.status):w.status===status)
    if (action==='process') {
      // Ensure every model in the official test bank has a review workflow, not only models with manually submitted notes.
      const represented = new Set(workflows.filter(w=>w.review_scope==='model' && w.status!=='failed').map(w=>w.test_id))
      const missing = tests.filter((test:any)=>!represented.has(test.test_id))
      if (missing.length) {
        setBusy(true); setError(''); setNotice('جارٍ إنشاء طلب مراجعة شامل للنماذج التي لا تملك سجلاً بعد: '+missing.length)
        const created:Workflow[]=[]; const creationErrors:string[]=[]
        for (let i=0;i<missing.length;i+=5) {
          const group=missing.slice(i,i+5)
          const results=await Promise.all(group.map(async (test:any)=>{
            const {data,error}=await supabase!.rpc('submit_admin_exam_ai_review',{
              p_test_id:test.test_id,p_review_scope:'model',p_question_id:null,p_rating:null,
              p_note:'مراجعة شاملة تلقائية لمخزون الأسئلة والنموذج. تحقق من الدقة العلمية، الإجابات، الخيارات، التكرار، الصياغة، الصعوبة، اكتمال الأسئلة وسلامة التفعيل.',
              p_suggested_change:null
            })
            if(error||!data?.workflow_id) return {ok:false as const,message:(test.title||test.test_id)+': '+(error?.message||'تعذر إنشاء سجل المراجعة')}
            return {ok:true as const,workflow:{id:String(data.workflow_id),test_id:test.test_id,question_id:null,review_scope:'model',rating:null,note:'مراجعة شاملة تلقائية لمخزون الأسئلة والنموذج.',suggested_change:null,status:'awaiting_execution_approval',created_at:new Date().toISOString()}}
          }))
          for(const result of results){if(result.ok)created.push(result.workflow);else creationErrors.push(result.message)}
        }
        if(creationErrors.length) setError('تعذر إنشاء سجلات لبعض النماذج: '+creationErrors.join(' | '))
        setNotice('تم إنشاء '+created.length+' سجل مراجعة شامل من أصل '+missing.length+' نموذج. ستبدأ معالجتها الآن.')
        await load()
        targets = [...targets,...created]
      }
    }
    if (action==='human') targets=[...new Map(targets.map(w=>[w.test_id,w])).values()]
    if (!targets.length) { setNotice('لا توجد طلبات في هذه المرحلة حالياً.'); setBusy(false); return }
    const actionLabel = action==='process'?'بدء معالجة':action==='apply'?'تطبيق التعديلات المقترحة على':'الاعتماد البشري النهائي للنماذج'
    const confirmText = action==='human'
      ? 'سيُسجّل اعتماد بشري نهائي لكل نموذج مستوفٍ للشروط عبر فحص قاعدة البيانات. لا يُفعّل النموذج إذا كانت أسئلته ناقصة أو غير معتمدة. عدد النماذج المرشحة: '+new Set(targets.map(w=>w.test_id)).size+'. هل تريد المتابعة؟'
      : 'سيتم '+actionLabel+' '+targets.length+' طلباً دفعة واحدة، مع تسجيل نتيجة كل طلب على حدة. '+(action==='apply'?'ستظل الأسئلة غير مفعّلة حتى الاعتماد البشري النهائي.':'')+' هل تريد المتابعة؟'
    if (!window.confirm(confirmText)) { setBusy(false); return }
    setBusy(true); setError(''); setNotice(action==='process'?'جارٍ بدء المعالجة الجماعية...':action==='apply'?'جارٍ تطبيق المقترحات...':'جارٍ تسجيل الاعتماد البشري الجماعي...')
    const failures:string[]=[]
    let succeeded=0
    try {
      const {data:sessionData,error:sessionError}=await supabase.auth.getSession()
      const token=sessionData.session?.access_token
      if (sessionError || !token) throw new Error('انتهت جلسة المدير. أعد تسجيل الدخول.')
      for (let i=0;i<targets.length;i+=3) {
        const batch=targets.slice(i,i+3)
        const results=await Promise.all(batch.map(async workflow=>{
          try {
            if (action==='process') {
              const response=await fetch('/api/admin-ai-review',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({workflowId:workflow.id})})
              const result=await response.json().catch(()=>({}))
              if (!response.ok || !result.success) throw new Error(result.error||'تعذرت المعالجة')
            } else if (action==='apply') {
              const {data,error:rpcError}=await supabase!.rpc('approve_admin_exam_ai_review_publish',{p_workflow_id:workflow.id})
              if (rpcError || data?.success===false) throw new Error(rpcError?.message||data?.error||'تعذر تطبيق الإصلاح')
            } else {
              // Final model approval must first close every applied AI workflow for this model.
              const pendingApplied=workflows.filter(w=>w.test_id===workflow.test_id&&w.status==='published')
              for (const applied of pendingApplied) {
                const {data,error:workflowError}=await supabase!.rpc('approve_admin_exam_ai_review_human',{p_workflow_id:applied.id})
                if (workflowError || data?.success===false) throw new Error(workflowError?.message||data?.error||'تعذر اعتماد تعديلات الأسئلة بشرياً')
              }
              const {data,error:rpcError}=await supabase!.rpc('admin_record_exam_model_human_decision',{p_test_id:workflow.test_id,p_decision:'approved',p_note:null})
              if (rpcError || data?.success===false) throw new Error(rpcError?.message||data?.error||'رفض فحص اكتمال النموذج أو الاعتماد البشري')
            }
            return {ok:true as const}
          } catch (e:any) {
            const title=tests.find((t:any)=>t.test_id===workflow.test_id)?.title||workflow.test_id
            return {ok:false as const,error:title+': '+(e?.message||'سبب غير محدد')}
          }
        }))
        for (const result of results) { if (result.ok) succeeded++; else failures.push(result.error) }
        setNotice('تقدم العملية: '+Math.min(i+batch.length,targets.length)+' من '+targets.length+' · نجح '+succeeded+' · تعذر '+failures.length)
      }
      await load()
      setNotice('اكتملت العملية الجماعية: نجح '+succeeded+' من '+targets.length+'. '+(action==='process'?'الطلبات الناجحة انتقلت إلى نتائج التحليل ومقترحات الإصلاح.':action==='apply'?'تم تطبيق المقترحات الناجحة، وهي ما زالت بانتظار الاعتماد البشري النهائي.':'تم تسجيل الاعتماد البشري النهائي للطلبات الناجحة.') )
      if (failures.length) setError('تعذر تنفيذ '+failures.length+' طلباً، والأسباب: '+failures.join(' | '))
    } catch (e:any) {
      setError(e?.message||'تعذرت العملية الجماعية.')
    } finally { setBusy(false) }
  }

  const submit = async () => {
    if (!supabase || busy) return
    if (scope==='specialty' && !reviewSpecialty) { setError('اختر التخصص المراد مراجعته أولاً.'); return }
    if (scope!=='specialty' && !testId) { setError('اختر نموذج الاختبار أولاً.'); return }
    if (note.trim().length<5) { setError('اكتب ملاحظة واضحة لا تقل عن خمسة أحرف.'); return }
    if (scope==='question' && !questionId) { setError('اختر السؤال الذي تريد مراجعته.'); return }
    if (files.some(f=>f.size>fileLimit)) { setError('حجم كل ملف يجب ألا يتجاوز 25 ميجابايت.'); return }
    const targetTests=scope==='specialty'?tests.filter((test:any)=>test.variant_group===reviewSpecialty):tests.filter((test:any)=>test.test_id===testId)
    if(!targetTests.length){setError('لا توجد نماذج مرتبطة بالتخصص المحدد.');return}
    setBusy(true); setError(''); setNotice('')
    const {data:userData}=await supabase.auth.getUser()
    if(!userData.user){setError('انتهت جلسة المدير. أعد تسجيل الدخول.');setBusy(false);return}
    const uploadErrors:string[]=[], created:string[]=[]
    for(const target of targetTests){
      const {data,error:rpcError}=await supabase.rpc('submit_admin_exam_ai_review',{
        p_test_id:target.test_id,
        p_review_scope:scope==='question'?'question':'model',
        p_question_id:scope==='question'?questionId:null,
        p_rating:rating?Number(rating):null,
        p_note:note.trim(),
        p_suggested_change:suggestion.trim()||null
      })
      if(rpcError||!data?.workflow_id){uploadErrors.push((target.title||'النموذج')+': '+(rpcError?.message||'تعذر إنشاء طلب المعالجة.'));continue}
      const workflowId=String(data.workflow_id);created.push(workflowId)
      for(const file of files){
        const safeName=file.name.replace(/[^\\p{L}\\p{N}._-]/gu,'_')
        const path=userData.user.id+'/'+workflowId+'/'+crypto.randomUUID()+'-'+safeName
        const uploaded=await supabase.storage.from('admin-ai-review-files').upload(path,file,{upsert:false,contentType:file.type||'application/octet-stream'})
        if(uploaded.error){uploadErrors.push(file.name+' ('+(target.title||'النموذج')+'): '+uploaded.error.message);continue}
        const saved=await supabase.from('admin_exam_ai_review_attachments').insert({
          workflow_id:workflowId,uploaded_by:userData.user.id,file_name:file.name,file_path:path,mime_type:file.type||null,size_bytes:file.size
        })
        if(saved.error) uploadErrors.push(file.name+': تعذر حفظ سجل المرفق.')
      }
    }
    if(created.length){
      setNote('');setSuggestion('');setRating('');setFiles([]);setQuestionId('')
      setTestId(targetTests[0].test_id)
      setPreviewOpen(true)
      if(scope==='specialty'){setPreviewResultScope('specialty');setReviewSpecialty(reviewSpecialty)}
      else {setPreviewResultScope(scope==='question'?'question':'model');if(scope==='question')setPreviewResultQuestionId(questionId)}
      setNotice((scope==='specialty'?'تم إنشاء طلب معالجة لكل نموذج في التخصص. عدد الطلبات: '+created.length+'. ':'تم إنشاء طلب المراجعة بنجاح. ')+(uploadErrors.length?'ملاحظات الرفع: '+uploadErrors.join(' | '):'ستظهر نتيجة كل طلب في نافذة المعاينة بعد بدء المعالجة واعتماد مراحلها.'))
    } else setError('لم يتم إنشاء أي طلب معالجة. '+uploadErrors.join(' | '))
    await load();setBusy(false)
  }

  const queueCandidateOpinion = async (feedback:any) => {
    if (!supabase || busy || queueingFeedback) return
    const db=supabase
    const feedbackRef='[رأي متقدم '+String(feedback.id)+']'
    const existingForFeedback=workflows.filter(w=>String(w.note||'').includes(feedbackRef))
    const alreadyProcessing=existingForFeedback.filter(w=>!['awaiting_execution_approval','failed'].includes(String(w.status)))
    if(existingForFeedback.length && alreadyProcessing.length===existingForFeedback.length){
      setNotice('هذا الرأي أُدرج مسبقاً. حالة طلباته الحالية: '+[...new Set(existingForFeedback.map(w=>String(w.status)))].join('، ')+'. افتح تفاصيل الطلبات لمتابعة النتائج.')
      return
    }

    const detail=[
      'رأي مستقل من استبيان تقييم المنصة.',
      'التخصص/المسمى الوظيفي الذي أدخله المتقدم: '+String(feedback.specialty_label||'غير مسجل في هذا الرأي'),
      'التقييم: '+String(feedback.experience_rating??'غير محدد')+'/5',
      'الصعوبات: '+String(feedback.difficulties||'لا توجد'),
      'المعوقات: '+String(feedback.obstacles||'لا توجد'),
      'الميزات المفيدة: '+(Array.isArray(feedback.useful_features)?feedback.useful_features.join('، '):'—'),
      'ملاحظات إضافية: '+String(feedback.additional_notes||'لا توجد'),
      'التوصيات: '+String(feedback.suggestions||'لا توجد')
    ].join('\\n')
    const allText=[feedback.difficulties,feedback.obstacles,feedback.suggestions,feedback.additional_notes,...(Array.isArray(feedback.useful_features)?feedback.useful_features:[])].filter(Boolean).join(' ')
    const globalPlatformIssue=/(التسجيل|الدخول|تسجيل الدخول|المنصه|المنصة|الجوال|الهاتف|المتصفح|بطء|سرع[هة]|استجاب[هة]|تحميل الصفح|تعليق|تقني|واجهه|واجهة|تعليمات|الوقت|الزمن|مده السؤال|مدة السؤال|وقت السؤال|دقيقه|دقيقة|ثواني|ثانية)/i.test(allText)
    const specialty=normalizeArabicSearch(String(feedback.specialty_label||''))
    const aliases:Record<string,string[]> = {
      accounting:['محاسب','محاسبه','حسابات'],business_admin:['اداره','اداره اعمال','اداري'],
      data_entry:['ادخال بيانات','مدخل بيانات'],drivers:['سائق','قياده'],electrical_maintenance:['كهرباء','صيانه كهربائيه'],
      financial_audit:['مدقق مالي','تدقيق مالي'],food_technology:['كيمياء غذائيه','هندسه غذائيه','تقنيه غذائيه'],
      forklift:['رافعات شوكيه','فوركلفت'],human_resources:['موارد بشريه','شؤون موظفين'],hvac_refrigeration:['تكييف','تبريد'],
      industrial_control:['تحكم صناعي'],industrial_security:['امن صناعي'],industrial_security_v2:['امن صناعي'],
      it_networks:['شبكات','تقنيه معلومات'],it_specialist_v1:['تقنيه معلومات','مختص حاسوب'],
      legal:['قانون','محامي'],machine_operators:['مشغل مكائن','تشغيل مكائن'],mechanical_maintenance:['صيانه ميكانيكيه'],
      mechatronics:['ميكاترونكس'],production:['انتاج','عامل انتاج'],quality:['مراقب جوده','جوده'],
      sales:['مبيعات','مندوب مبيعات'],security_guard:['حارس بوابه','حارس امن','حراسه'],security_guard_v2:['حارس بوابه','حارس امن'],
      supervision_control:['اشراف','رقابه'],warehouse:['مخازن','امين مخزن']
    }
    const specialtyTargets=specialty?tests.filter((test:any)=>{
      const group=String(test.variant_group||'')
      const title=normalizeArabicSearch(specialtyName(group,String(test.title||'')))
      const key=normalizeArabicSearch(group)
      const candidates=[title,key,...(aliases[group]||[]).map(normalizeArabicSearch)]
      return candidates.some(value=>value && (value.includes(specialty)||specialty.includes(value)))
    }):[]
    const targets=globalPlatformIssue?tests:specialtyTargets
    if(!targets.length){
      setError(specialty
        ? 'تعذر تصنيف تخصص هذا الرأي إلى مجموعة نماذج معروفة. لم تُنشأ مهام خاطئة؛ راجع المسمى الوظيفي أو اربطه بتخصص من مكتبة الاختبارات.'
        : 'هذا الرأي لا يحتوي على تخصص محفوظ أو ملاحظة عامة قابلة للتوزيع. لم تُنشأ مهام حتى لا تُرسل إلى نماذج غير معنية.')
      return
    }
    const scopeText=globalPlatformIssue
      ? 'نطاق المراجعة: ملاحظة عامة تخص المنصة أو تجربة الدخول/الأداء/زمن الأسئلة. راجع هذا الجانب في جميع التخصصات وجميع نماذجها، مع عدم إدخال تغييرات تخصصية لا تخص هذا الرأي.'
      : 'نطاق المراجعة: ملاحظة تخصصية فقط. راجع هذا التخصص وجميع نماذجه التابعة له، ولا تعمم التغيير على تخصصات أخرى.'
    const timeText=/(الوقت|الزمن|مده السؤال|مدة السؤال|وقت السؤال|دقيقه|دقيقة|ثواني|ثانية)/i.test(allText)
      ? 'توصية زمنية عامة: قيّم الزمن المحدد لكل سؤال في جميع النماذج بحسب نوع السؤال وصعوبته وخطوات الحل والقراءة؛ اقترح زمناً واقعياً عادلاً، ولا تخفض الزمن آلياً أو تستخدم زمناً موحداً لكل الأسئلة.'
      : 'افحص الزمن فقط إذا وردت ملاحظة ذات صلة أو ظهر خلل واضح في ملاءمته لطبيعة السؤال.'
    const recommendation=scopeText+' '+timeText+' راجع وضوح الصياغة، صحة الإجابة الوحيدة، تقارب الخيارات، عدم التكرار، وملاءمة السؤال للتخصص. لا تخترع حقائق تخصصية، ولا تنشر أي تعديل دون اعتماد المدير.'
    setQueueingFeedback(String(feedback.id));setBusy(true);setError('');setNotice('')
    try {
      const {data:userData}=await db.auth.getUser()
      if(!userData.user) throw new Error('انتهت جلسة المدير. أعد تسجيل الدخول.')
      const createdIds:string[]=[]
      const failures:string[]=[]
      const created=await Promise.all(targets.map(async(target:any)=>{
        const previous=existingForFeedback.find(w=>String(w.test_id)===String(target.test_id))
        if(previous && String(previous.status)==='awaiting_execution_approval') return String(previous.id)
        if(previous) return null
        const {data,error:rpcError}=await db.rpc('submit_admin_exam_ai_review',{
          p_test_id:target.test_id,p_review_scope:'model',p_question_id:null,
          p_rating:feedback.experience_rating?Number(feedback.experience_rating):null,
          p_note:feedbackRef+' '+detail+'\\n'+scopeText,p_suggested_change:recommendation
        })
        if(rpcError||!data?.workflow_id){failures.push((target.title||'نموذج')+': '+(rpcError?.message||'تعذر إنشاء المهمة.'));return null}
        return String(data.workflow_id)
      }))
      createdIds.push(...created.filter(Boolean) as string[])
      if(!createdIds.length){
        setNotice('لا توجد طلبات جديدة أو معلقة لإعادة المحاولة لهذا الرأي. راجع حالة الطلبات السابقة.')
        await load()
        setQueueingFeedback('');setBusy(false)
        return
      }
      const {data:sessionData,error:sessionError}=await db.auth.getSession()
      const token=sessionData.session?.access_token
      if(sessionError||!token) throw new Error('انتهت جلسة المدير قبل بدء التحليل.')
      let processed=0
      const processingErrors:string[]=[]
      for(let i=0;i<createdIds.length;i+=3){
        const batch=createdIds.slice(i,i+3)
        const results=await Promise.all(batch.map(async(workflowId)=>{
          try{
            const response=await fetch('/api/admin-ai-review',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({workflowId})})
            const result=await response.json().catch(()=>({}))
            if(!response.ok||!result.success) throw new Error(result.error||'تعذرت المعالجة')
            return {ok:true as const}
          }catch(e:any){return {ok:false as const,error:e?.message||'خطأ غير معروف'}}
        }))
        for(const result of results){if(result.ok)processed++;else processingErrors.push(result.error)}
      }
      const scopeLabel=globalPlatformIssue?'جميع التخصصات والنماذج':('نماذج التخصص: '+String(feedback.specialty_label||'غير محدد'))
      setNotice('تم تجهيز/استئناف معالجة الرأي بشكل مستقل على '+createdIds.length+' نموذج ضمن '+scopeLabel+'، وبدأ التحليل الآلي فوراً. اكتمل تحليل '+processed+' طلباً من '+createdIds.length+'. '+(failures.length?'تعذر إنشاء '+failures.length+' مهمة. ':'')+(processingErrors.length?'تعذر تحليل '+processingErrors.length+' مهمة؛ ستظهر في سجل الأخطاء. ':'')+'كل تعديل يبقى بانتظار مراجعتك واعتمادك قبل النشر.')
      if(failures.length||processingErrors.length)setError([...failures,...processingErrors].join(' | '))
      await load()
    }catch(e:any){setError(e?.message||'تعذرت جدولة الرأي أو بدء المعالجة.')}
    setQueueingFeedback('');setBusy(false)
  }

  const startProcessing = async (id:string) => {
    if (!supabase || busy) return
    if (!window.confirm('سيبدأ الآن تحليل الأسئلة باستخدام الذكاء الاصطناعي. ستبقى أي تعديلات مقترحة غير منشورة حتى اعتمادك البشري. هل تريد المتابعة؟')) return
    setBusy(true); setError(''); setNotice('')
    try {
      const {data:sessionData,error:sessionError}=await supabase.auth.getSession()
      const token=sessionData.session?.access_token
      if (sessionError || !token) throw new Error('انتهت جلسة المدير. أعد تسجيل الدخول.')
      const response=await fetch('/api/admin-ai-review',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({workflowId:id})})
      const result=await response.json().catch(()=>({}))
      if (!response.ok || !result.success) throw new Error(result.error||'تعذرت المعالجة.')
      setNotice(result.proposed_changes>0
        ? 'اكتمل التحليل: '+result.findings+' ملاحظة و'+result.proposed_changes+' تعديلات مقترحة. تنتظر مراجعتك واعتمادك.'
        : 'اكتمل التحليل دون تعديلات مقترحة. لم يتم تغيير أي سؤال.')
      await load()
    } catch(e:any) { setError(e?.message||'تعذرت المعالجة بالذكاء الاصطناعي.') }
    setBusy(false)
  }

  const approve = async (id:string, action:'publish'|'human') => {
    if (!supabase || busy) return
    const promptText=action==='publish'
      ? 'سيتم تطبيق المقترحات المحللة على الأسئلة مع إبقائها غير مفعّلة حتى الاعتماد البشري. هل تريد المتابعة؟'
      : 'هذا اعتماد بشري نهائي للأسئلة المعدلة. هل راجعت المحتوى والتغييرات؟'
    if (!window.confirm(promptText)) return
    setBusy(true); setError(''); setNotice('')
    const fn=action==='publish'?'approve_admin_exam_ai_review_publish':'approve_admin_exam_ai_review_human'
    const {data,error:rpcError}=await supabase.rpc(fn,{p_workflow_id:id})
    if (rpcError || data?.success===false) setError('تعذر تنفيذ الاعتماد: '+(rpcError?.message||data?.error||'تحقق من حالة الطلب.'))
    else setNotice(action==='publish'?'تم تطبيق المقترحات. ما زال الاعتماد البشري النهائي مطلوباً قبل تفعيل الأسئلة.':'تم تسجيل الاعتماد البشري النهائي بنجاح.')
    await load(); setBusy(false)
  }

  const recordModelDecision = async (id:string, decision:'approved'|'revision_requested') => {
    if (!supabase || busy) return
    const note=decision==='approved'?'':(window.prompt('اكتب سبب إرجاع النموذج للتعديل (خمسة أحرف على الأقل):')||'').trim()
    if (decision==='revision_requested' && note.length<5) { setError('يلزم كتابة سبب واضح لإرجاع النموذج للتعديل.'); return }
    if (!window.confirm(decision==='approved'?'تأكيد اعتماد النموذج بشرياً؟ سيتم تفعيله فقط إذا كانت جميع أسئلته مكتملة ومفعّلة.':'تأكيد تسجيل طلب تعديل النموذج؟')) return
    setBusy(true); setError(''); setNotice('')
    const {data,error:rpcError}=await supabase.rpc('admin_record_exam_model_human_decision',{p_test_id:id,p_decision:decision,p_note:note||null})
    if (rpcError || data?.success===false) setError('تعذر تسجيل قرار النموذج: '+(rpcError?.message||data?.error||''))
    else setNotice(decision==='approved'?'تم اعتماد النموذج وتفعيله بعد اجتياز فحص اكتمال جميع الأسئلة.':'تم تسجيل إعادة النموذج للتعديل وحفظ السبب.')
    await load(); setBusy(false)
  }

  const recordQuestionDecision = async (id:string, decision:'approved'|'rejected'|'revision_requested') => {
    if (!supabase || busy) return
    const note=decision==='approved'?'':(window.prompt(decision==='rejected'?'اكتب سبب رفض السؤال:':'اكتب التعديل المطلوب على السؤال:')||'').trim()
    if (decision!=='approved' && note.length<5) { setError('يلزم كتابة سبب واضح لا يقل عن خمسة أحرف.'); return }
    if (!window.confirm(decision==='approved'?'تأكيد اعتماد هذا السؤال بشرياً؟':'تأكيد تسجيل القرار على هذا السؤال؟')) return
    setBusy(true); setError(''); setNotice('')
    const {data,error:rpcError}=await supabase.rpc('admin_set_exam_question_human_decision',{p_question_id:id,p_decision:decision,p_note:note||null})
    if (rpcError || data?.success===false) setError('تعذر تسجيل قرار السؤال: '+(rpcError?.message||data?.error||''))
    else setNotice(decision==='approved'?'تم اعتماد السؤال وتفعيله للمتقدمين.':'تم حفظ قرار مراجعة السؤال.')
    const refreshed=await supabase.from('test_questions').select('id,question_text,question_type,options,correct_answer,points,time_limit_seconds,difficulty_level,ai_review_status,ai_review_notes,is_active,requires_manual_grading,grading_rubric').eq('test_id',testId).order('sort_order')
    if (!refreshed.error) setQuestions(refreshed.data||[])
    await load(); setBusy(false)
  }

  const submitQuestionReview = async (question:any) => {
    if(!supabase||busy||questionReviewBusy) return
    const questionNote=(questionNotes[question.id]||'').trim()
    const recommendation=(questionRecommendations[question.id]||'').trim()
    const selectedFiles=questionFiles[question.id]||[]
    if(questionNote.length<5){setError('اكتب ملاحظة واضحة لهذا السؤال لا تقل عن خمسة أحرف.');return}
    if(selectedFiles.some(file=>file.size>fileLimit)){setError('حجم كل مرفق يجب ألا يتجاوز 25 ميجابايت.');return}
    setQuestionReviewBusy(question.id);setError('');setNotice('')
    const {data,error:rpcError}=await supabase.rpc('submit_admin_exam_ai_review',{
      p_test_id:testId,p_review_scope:'question',p_question_id:question.id,
      p_rating:null,p_note:questionNote,
      p_suggested_change:recommendation||null
    })
    if(rpcError||!data?.workflow_id){
      setError('تعذر إرسال ملاحظة السؤال إلى مركز المعالجة: '+(rpcError?.message||'لم يرجع النظام رقم الطلب.'))
      setQuestionReviewBusy('');return
    }
    const {data:userData}=await supabase.auth.getUser()
    if(!userData.user){setError('انتهت جلسة المدير. أعد تسجيل الدخول لإكمال رفع المرفقات.');setQuestionReviewBusy('');return}
    const workflowId=String(data.workflow_id), uploadErrors:string[]=[]
    for(const file of selectedFiles){
      const safeName=file.name.replace(/[^\\p{L}\\p{N}._-]/gu,'_')
      const path=userData.user.id+'/'+workflowId+'/'+crypto.randomUUID()+'-'+safeName
      const uploaded=await supabase.storage.from('admin-ai-review-files').upload(path,file,{upsert:false,contentType:file.type||'application/octet-stream'})
      if(uploaded.error){uploadErrors.push(file.name+': '+uploaded.error.message);continue}
      const saved=await supabase.from('admin_exam_ai_review_attachments').insert({
        workflow_id:workflowId,uploaded_by:userData.user.id,file_name:file.name,file_path:path,
        mime_type:file.type||null,size_bytes:file.size
      })
      if(saved.error) uploadErrors.push(file.name+': تعذر حفظ سجل الملف.')
    }
    setQuestionNotes(old=>({...old,[question.id]:''}))
    setQuestionRecommendations(old=>({...old,[question.id]:''}))
    setQuestionFiles(old=>({...old,[question.id]:[]}))
    setPreviewResultScope('question');setPreviewResultQuestionId(question.id)
    setNotice('تم إرسال ملاحظة السؤال رقم '+(questions.findIndex((q:any)=>q.id===question.id)+1)+' إلى مركز المعالجة وربطها بالنموذج. '+(uploadErrors.length?'تعذر رفع بعض المرفقات: '+uploadErrors.join(' | '):''))
    await load()
    setQuestionReviewBusy('')
  }

  const beginQuestionEdit = (question:any) => {
    setEditingQuestionId(question.id)
    setEditQuestionText(String(question.question_text||''))
    setEditOptions(Array.isArray(question.options)?question.options.map((option:any)=>typeof option==='string'?option:formatValue(option)).join('\n'):'')
    setEditCorrectAnswer(formatValue(question.correct_answer)==='غير محدد'?'':formatValue(question.correct_answer))
    setEditPoints(String(question.points??1))
    setEditTimeSeconds(question.time_limit_seconds==null?'':String(question.time_limit_seconds))
    setEditRubric(String(question.grading_rubric||''))
  }
  const saveQuestionEdit = async () => {
    if(!supabase||busy||!editingQuestionId) return
    if(editQuestionText.trim().length<5){setError('اكتب نص السؤال كاملاً قبل الحفظ.');return}
    const points=Number(editPoints)
    const time=editTimeSeconds.trim()===''?null:Number(editTimeSeconds)
    if(!Number.isFinite(points)||points<0||points>100){setError('أدخل درجة صحيحة بين صفر و100.');return}
    if(time!==null&&(!Number.isInteger(time)||time<0||time>7200)){setError('أدخل الزمن بالثواني بين صفر و7200.');return}
    setBusy(true);setError('');setNotice('')
    const options=editOptions.split('\n').map(x=>x.trim()).filter(Boolean)
    const {data,error:saveError}=await supabase.rpc('admin_update_exam_question',{
      p_question_id:editingQuestionId,p_question_text:editQuestionText.trim(),
      p_options:options,p_correct_answer:editCorrectAnswer.trim()||null,
      p_points:points,p_time_limit_seconds:time,p_grading_rubric:editRubric.trim()||null
    })
    if(saveError||data?.success===false){setError('تعذر حفظ تعديل السؤال: '+(saveError?.message||data?.error||'تحقق من صلاحية المدير.'));setBusy(false);return}
    setNotice('تم حفظ التعديل وتسجيله في سجل المراجعة. أعيد السؤال إلى حالة «بانتظار الاعتماد البشري».')
    setEditingQuestionId('')
    await fetchTestQuestions(testId)
    await load()
    setBusy(false)
  }

  const openAttachment = async (file:Attachment) => {
    if (!supabase) return
    const {data,error:linkError}=await supabase.storage.from('admin-ai-review-files').createSignedUrl(file.file_path,300)
    if (linkError || !data?.signedUrl) { setError('تعذر فتح الملف: '+(linkError?.message||'')); return }
    window.open(data.signedUrl,'_blank','noopener,noreferrer')
  }

  return <section className="build-center" dir="rtl">
    <header className="build-center-hero">
      <div className="build-center-hero-icon"><Sparkles size={30}/></div>
      <div><span>صلاحية الحساب: {managerRole==='admin'?'مدير منصة معتمد':managerRole}</span><span>مركز المراجعة والإدارة الذكية</span><h2>مركز المعالجة بالذكاء الاصطناعي</h2><p>متابعة طلبات مراجعة نماذج الاختبارات، الملاحظات، التوصيات، واعتمادات النشر والاعتماد البشري.</p></div>
      <button type="button" onClick={()=>void load()} disabled={loading}><RefreshCw size={17}/> تحديث السجل</button>
    </header>

    <section className="build-center-card" style={{marginBottom:18}}>
      <div className="build-center-card-title"><h3><FileText size={18}/> آراء المتقدمين وتوصياتهم</h3><span>{candidateFeedback.length} رأي محفوظ</span></div>
      <p>يُعالج كل رأي منفرداً. تُوجَّه الملاحظات التخصصية إلى جميع نماذج تخصص صاحب الرأي، بينما تُوجَّه ملاحظات المنصة والدخول والأداء والزمن إلى جميع التخصصات. يبدأ التحليل فور الإرسال، ولا تُنشر التعديلات دون اعتماد المدير.</p>
      {!candidateFeedback.length?<p className="build-center-empty">لا توجد آراء متقدمين مسجلة.</p>:<div className="build-center-workflow-list">{candidateFeedback.map((f:any)=><article className="build-center-workflow" key={f.id}>
        <header><div><b>تقييم المتقدم · {f.experience_rating??'—'} / 5</b><small>{new Date(f.created_at).toLocaleString('ar')}</small></div><span className="build-center-status review">رأي متقدم</span></header>
        {f.specialty_label&&<p><b>تخصص المتقدم:</b> {f.specialty_label}</p>}{f.difficulties&&<p><b>الصعوبات:</b> {f.difficulties}</p>}{f.obstacles&&<p><b>المعوقات:</b> {f.obstacles}</p>}
        {f.suggestions&&<p><b>التوصيات:</b> {f.suggestions}</p>}{f.additional_notes&&<p><b>ملاحظات أخرى:</b> {f.additional_notes}</p>}
        {Array.isArray(f.useful_features)&&f.useful_features.length>0&&<p><b>ميزات مفيدة:</b> {f.useful_features.join('، ')}</p>}
        <footer><button type="button" disabled={busy||!!queueingFeedback} onClick={()=>void queueCandidateOpinion(f)}><Send size={15}/>{queueingFeedback===String(f.id)?'جارٍ تحليل الرأي وجدولته...':'استكمال تحليل الرأي وإعادة المحاولة عند التعثر'}</button></footer>
      </article>)}</div>}
    </section>

    <div className="build-center-stats">
      <article><span>إجمالي الطلبات</span><b>{counts.total}</b></article>
      <article><span>بانتظار بدء المعالجة</span><b>{counts.waiting}</b></article>
      <article><span>قيد المعالجة</span><b>{counts.processing}</b></article>
      <article><span>بانتظار تطبيق الإصلاح</span><b>{counts.awaitingApply}</b></article>
      <article><span>بانتظار الاعتماد البشري</span><b>{counts.awaitingHuman}</b></article>
      <article><span>معتمد بشرياً</span><b>{counts.done}</b></article>
      <article><span>اكتمل دون تعديل</span><b>{counts.noChanges}</b></article>
      <article><span>تعذر الإصلاح</span><b>{counts.failed}</b></article>
    </div>
    <section className="build-center-bulk-panel">
      <div><b>إدارة جماعية لجميع النماذج والطلبات</b><small>تُنفّذ الطلبات على دفعات متوازية (3 طلبات)، ويُحفظ نجاح أو سبب تعثر كل طلب منفرداً.</small></div>
      <div className="build-center-bulk-actions">
        <button type="button" disabled={busy||counts.waiting===0} onClick={()=>void runBatchAction('process')}><Sparkles size={16}/> بدء معالجة جميع الطلبات ({counts.waiting})</button>
        <button type="button" disabled={busy||retryableFailed.length===0} onClick={()=>void requeueFailed()}>إعادة جدولة الحالات المتعثرة ({retryableFailed.length})</button>
        <button type="button" disabled={busy||counts.awaitingApply===0} onClick={()=>void runBatchAction('apply')}>تطبيق جميع الإصلاحات ({counts.awaitingApply})</button>
        <button type="button" disabled={busy||counts.awaitingHuman===0} onClick={()=>void runBatchAction('human')}><ShieldCheck size={16}/> اعتماد النماذج المستوفية بشرياً ({counts.awaitingHuman})</button>
      </div>
      <p>الحالات واضحة: «معتمد بشرياً» تعني اكتمال الاعتماد، «اكتمل دون تعديل» تعني أن المراجعة لم تجد إصلاحاً مطلوباً، و«تعذر الإصلاح» تعرض سبب الفشل لمتابعته. الاعتماد الجماعي لا يشمل الطلبات الفاشلة أو التي لم تُراجع.</p>
    </section>

    {(error||notice)&&<div className={error?'build-center-alert error':'build-center-alert success'} role="status">{error?<AlertCircle size={18}/>:<CheckCircle2 size={18}/>}<span>{error||notice}</span><button type="button" onClick={()=>{setError('');setNotice('')}} aria-label="إغلاق"><X size={16}/></button></div>}

    <section className="build-center-card build-center-library">
      <div className="build-center-card-title"><h3><BookOpen size={19}/> مكتبة نماذج الاختبارات والمراجعة النهائية</h3><span>{tests.length} نموذجاً · {tests.filter((t:any)=>t.is_active).length} مفعّل</span></div>
      <p className="build-center-library-intro">استعرض جميع النماذج حسب التخصص، وافتح الأسئلة والخيارات والإجابات النموذجية والدرجات والأزمنة قبل اتخاذ قرار الاعتماد البشري.</p>
      <div className="build-center-filters">
        <div className="build-center-search-row">
          <label className="build-center-search-field"><Search size={19}/><input value={bankDraftQuery} onChange={e=>setBankDraftQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();submitBankSearch()}}} placeholder="اكتب اسم التخصص أو النموذج مثل: محاسبة" aria-label="البحث في نماذج الاختبارات"/></label>
          <button type="button" className="build-center-search-button" onClick={submitBankSearch} disabled={loading}><Search size={16}/> بحث</button>
          <button type="button" className="build-center-search-clear" onClick={clearBankSearch} disabled={!bankDraftQuery&&!bankQuery&&bankStatus==='all'}><X size={15}/> مسح</button>
        </div>
        <div className="build-center-filter-row build-center-specialty-row">
          <label htmlFor="build-center-specialty"><BookOpen size={16}/> اختر التخصص</label>
          <select id="build-center-specialty" value={specialtyFilter} onChange={e=>setSpecialtyFilter(e.target.value)}>
            <option value="all">جميع التخصصات ({new Set(tests.map((t:any)=>t.variant_group).filter(Boolean)).size})</option>
            {[...new Set(tests.map((t:any)=>String(t.variant_group||'')).filter(Boolean))].sort((a,b)=>specialtyName(a).localeCompare(specialtyName(b),'ar')).map(group=><option key={group} value={group}>{specialtyName(group)} · {tests.filter((t:any)=>t.variant_group===group).length} نماذج</option>)}
          </select>
        </div>
        <div className="build-center-filter-row">
          <label htmlFor="build-center-bank-status"><Filter size={16}/> تصفية النماذج</label>
          <select id="build-center-bank-status" value={bankStatus} onChange={e=>setBankStatus(e.target.value)}><option value="all">كل النماذج</option><option value="active">النماذج المفعّلة</option><option value="inactive">النماذج غير المفعّلة</option></select>
        </div>
      </div>
      <p className="build-center-search-results" role="status" aria-live="polite">{loading?'جارٍ تحديث النتائج...':'نتيجة البحث: '+filteredTests.length+' من أصل '+tests.length+' نموذجاً'}{bankQuery?' · البحث عن: '+bankQuery:''}</p>
      {loading?<p className="build-center-empty">جارٍ تحميل مكتبة النماذج...</p>:!filteredTests.length?<div className="build-center-no-results"><Search size={24}/><b>لم نعثر على نموذج مطابق</b><span>جرّب كتابة جزء من اسم التخصص، أو اضغط «مسح» لعرض جميع النماذج.</span><button type="button" onClick={clearBankSearch}>عرض جميع النماذج</button></div>:
        <div className="build-center-test-library">{filteredTests.map((test:any)=><article key={test.test_id} className={test.test_id===testId?'selected':''}>
          <div className="build-center-test-info"><b>{test.title||'نموذج دون عنوان'}</b><small>{specialtyName(String(test.variant_group||''),String(test.title||''))} · {test.variant_group||'دون رمز تخصص'}</small><span className={'build-center-status '+(test.is_active?'done':'pending')}>{test.is_active?'مفعّل':'غير مفعّل'}</span>
            {modelApprovals[test.test_id]&&<span className={'build-center-status '+(modelApprovals[test.test_id].decision==='approved'?'done':'danger')}>{modelApprovals[test.test_id].decision==='approved'?'اعتماد بشري مسجل':'أعيد للمراجعة'}</span>}
          </div>
          <div className="build-center-test-actions">
            <button type="button" onClick={()=>openTestPreview(test.test_id)}><Eye size={16}/> اختيار النموذج ومعاينة أسئلته</button>
            <button type="button" disabled={busy} onClick={()=>void recordModelDecision(test.test_id,'approved')}><ShieldCheck size={15}/> اعتماد النموذج</button>
            <button type="button" disabled={busy} onClick={()=>void recordModelDecision(test.test_id,'revision_requested')}>إرجاع للتعديل</button>
          </div>
        </article>)}</div>}
      {previewOpen&&<div className="build-center-preview-backdrop" role="presentation"><section className="build-center-question-preview" role="dialog" aria-modal="true" aria-label="معاينة نموذج الاختبار">
        <header><div><h4><ListChecks size={18}/> معاينة النموذج</h4><b>{selectedTest?.title||'نموذج الاختبار'}</b><small>{selectedTest?.variant_group||''}</small></div><button type="button" className="build-center-preview-close" onClick={()=>setPreviewOpen(false)}><X size={16}/> إغلاق المعاينة</button></header>
        {previewLoading?<p className="build-center-empty"><RefreshCw size={16} className="build-center-spin"/> جارٍ تحميل أسئلة النموذج...</p>:previewError?<p className="build-center-error-text">{previewError}</p>:!questions.length?<p className="build-center-empty">لا توجد أسئلة متاحة للمعاينة في هذا النموذج.</p>:
          <><div className="build-center-preview-summary"><span>{questions.length} سؤالاً</span><span>{questions.filter(q=>q.is_active).length} مفعّل</span><span>{questions.reduce((sum,q)=>sum+Number(q.points||0),0)} درجة</span></div>
          <section className="build-center-preview-results">
            <header><div><h4><Sparkles size={18}/> نتيجة المعالجة والاعتماد</h4><small>تظهر هنا نتائج الذكاء الاصطناعي والتنفيذ والاعتماد البشري لهذا النطاق.</small></div>
              <select aria-label="نطاق نتائج المعالجة" value={previewResultScope} onChange={e=>setPreviewResultScope(e.target.value as 'question'|'model'|'specialty')}><option value="question">نتائج سؤال محدد</option><option value="model">نتائج النموذج كاملاً</option><option value="specialty">نتائج التخصص كاملاً</option></select>
            </header>
            {previewResultScope==='question'&&<label className="build-center-result-question">اختر السؤال<select value={previewResultQuestionId} onChange={e=>setPreviewResultQuestionId(e.target.value)}><option value="">اختر السؤال لعرض نتيجته</option>{questions.map((q:any,i:number)=><option key={q.id} value={q.id}>السؤال {i+1}: {String(q.question_text||'').slice(0,85)}</option>)}</select></label>}
            {previewResultScope==='specialty'&&<p className="build-center-result-hint">التخصص: <b>{specialtyName(String(selectedTest?.variant_group||''),String(selectedTest?.title||''))}</b> · تُجمع نتائج جميع نماذج هذا التخصص.</p>}
            {!previewResultWorkflows.length?<p className="build-center-empty">لا توجد نتيجة معالجة مسجلة لهذا النطاق حتى الآن. ارفع ملاحظة أو توصية أولاً.</p>:
              <div className="build-center-result-list">{previewResultWorkflows.map(w=>{
                const relatedTest=tests.find((t:any)=>t.test_id===w.test_id)
                return <article key={w.id} className="build-center-result-item">
                  <header><div><b>{relatedTest?.title||'نموذج الاختبار'}</b><small>{w.review_scope==='question'?'مراجعة السؤال المحدد':'مراجعة النموذج'} · {new Date(w.created_at).toLocaleString('ar')}</small></div><span className={'build-center-status '+(statusClass[w.status]||'pending')}>{statusLabels[w.status]||w.status}</span></header>
                  <p><b>الملاحظة المرفوعة:</b> {w.note}</p>
                  {w.suggested_change&&<p><b>التوصية:</b> {w.suggested_change}</p>}
                  {w.error_message&&<p className="build-center-error-text">تعذر التنفيذ: {w.error_message}</p>}
                  {w.ai_analysis?<div className="build-center-result-analysis">
                    <b>نتيجة المعالجة الفعلية</b><p>{w.ai_analysis.summary||'اكتمل التحليل دون ملخص.'}</p>
                    <div className="build-center-result-counts"><span>{Array.isArray(w.ai_analysis.findings)?w.ai_analysis.findings.length:0} ملاحظة</span><span>{Array.isArray(w.ai_analysis.question_patches)?w.ai_analysis.question_patches.length:0} تعديل مقترح</span><span>{w.ai_model||'نموذج الذكاء الاصطناعي غير محدد'}</span></div>
                    {Array.isArray(w.ai_analysis.findings)&&w.ai_analysis.findings.map((finding:any,i:number)=><p key={i}><b>{finding.severity||'ملاحظة'}:</b> {finding.issue||String(finding)} {finding.recommendation?'— التوصية: '+finding.recommendation:''}</p>)}
                    {Array.isArray(w.ai_analysis.question_patches)&&w.ai_analysis.question_patches.map((patch:any,i:number)=><details key={patch.question_id||i}><summary>التعديل المقترح للسؤال {i+1}</summary><p>{patch.question_text}</p><p><b>الإجابة:</b> {formatValue(patch.correct_answer)} · <b>الدرجة:</b> {formatValue(patch.points)} · <b>الزمن:</b> {formatValue(patch.time_limit_seconds)} ثانية</p><p>{patch.quality_notes||''}</p></details>)}
                    {w.status==='published'?<p className="build-center-result-state"><CheckCircle2 size={15}/> تم تطبيق التعديلات المقترحة، وهي بانتظار الاعتماد البشري النهائي.</p>:w.status==='human_approved'?<p className="build-center-result-state"><CheckCircle2 size={15}/> تم الاعتماد البشري النهائي.</p>:w.status==='ai_reviewed_no_changes'?<p className="build-center-result-state"><CheckCircle2 size={15}/> اكتملت المعالجة دون تعديلات مطلوبة.</p>:null}
                  </div>:<p className="build-center-result-hint">لم تبدأ المعالجة بعد؛ الطلب محفوظ وينتظر موافقة المدير على بدء التحليل.</p>}
                  <footer>
                    {w.status==='awaiting_execution_approval'&&<button type="button" disabled={busy} onClick={()=>void startProcessing(w.id)}><Sparkles size={15}/> بدء المعالجة</button>}
                    {w.status==='awaiting_publish_approval'&&<button type="button" disabled={busy} onClick={()=>void approve(w.id,'publish')}>تطبيق التعديلات المقترحة</button>}
                    {w.status==='published'&&<button type="button" disabled={busy} onClick={()=>void approve(w.id,'human')}><ShieldCheck size={15}/> الاعتماد البشري النهائي</button>}
                    {w.status==='human_approved'&&<span className="build-center-approved"><CheckCircle2 size={15}/> معتمد بشرياً</span>}
                    {w.status==='ai_reviewed_no_changes'&&<span className="build-center-approved"><CheckCircle2 size={15}/> لا توجد تعديلات مطلوبة</span>}
                    {w.status==='failed'&&<span className="build-center-error-text">فشلت المعالجة؛ راجع سبب التعذر في الأعلى.</span>}
                  </footer>
                </article>
              })}</div>}
          </section>
          <div className="build-center-question-search">
            <Search size={18}/>
            <input value={questionSearch} onChange={e=>setQuestionSearch(e.target.value)} placeholder="ابحث داخل أسئلة هذا النموذج..." aria-label="البحث داخل أسئلة النموذج"/>
            <span>{filteredPreviewQuestions.length} / {questions.length}</span>
            {questionSearch&&<button type="button" onClick={()=>setQuestionSearch('')} aria-label="مسح البحث"><X size={15}/></button>}
          </div>
          {editingQuestionId&&<div className="build-center-question-editor">
            <header><h4>تعديل السؤال قبل الاعتماد</h4><button type="button" onClick={()=>setEditingQuestionId('')}><X size={16}/> إلغاء</button></header>
            <label>نص السؤال<textarea rows={4} value={editQuestionText} onChange={e=>setEditQuestionText(e.target.value)}/></label>
            <label>الخيارات (كل خيار في سطر مستقل)<textarea rows={5} value={editOptions} onChange={e=>setEditOptions(e.target.value)} placeholder="الخيار الأول\nالخيار الثاني\nالخيار الثالث\nالخيار الرابع"/></label>
            <label>الإجابة الصحيحة / النموذجية<input value={editCorrectAnswer} onChange={e=>setEditCorrectAnswer(e.target.value)}/></label>
            <div className="build-center-editor-fields"><label>الدرجة<input type="number" min="0" max="100" step="0.5" value={editPoints} onChange={e=>setEditPoints(e.target.value)}/></label><label>الزمن بالثواني<input type="number" min="0" max="7200" value={editTimeSeconds} onChange={e=>setEditTimeSeconds(e.target.value)} placeholder="فارغ = دون حد"/></label></div>
            <label>معيار التصحيح<textarea rows={3} value={editRubric} onChange={e=>setEditRubric(e.target.value)}/></label>
            <button type="button" className="build-center-primary" disabled={busy} onClick={()=>void saveQuestionEdit()}>{busy?'جارٍ الحفظ...':'حفظ التعديل وإعادته للمراجعة'}</button>
          </div>}
          <div className="build-center-question-list">{filteredPreviewQuestions.map((question:any)=><article key={question.id}>
            <header><b>السؤال {questions.findIndex((item:any)=>item.id===question.id)+1}</b><span>{question.difficulty_level||'مستوى غير محدد'}</span><span>{question.is_active?'مفعّل':'غير مفعّل'}</span></header>
            <p className="build-center-question-text">{question.question_text||'نص السؤال غير متوفر'}</p>
            {Array.isArray(question.options)&&question.options.length>0?<ol className="build-center-options">{question.options.map((option:any,i:number)=><li key={i}>{formatValue(option)}</li>)}</ol>:<p className="build-center-no-options">سؤال مقالي أو لا يحتوي على خيارات متعددة.</p>}
            <div className="build-center-question-meta"><span>الإجابة النموذجية: <b>{formatValue(question.correct_answer)}</b></span><span>الدرجة: {Number(question.points||0)}</span><span><Clock3 size={13}/> {question.time_limit_seconds?Math.floor(question.time_limit_seconds/60)+' د '+question.time_limit_seconds%60+' ث':'دون زمن محدد'}</span>{question.requires_manual_grading&&<span>يحتاج تصحيحاً يدوياً</span>}</div>
            {(question.ai_review_status||question.ai_review_notes)&&<div className="build-center-question-ai"><b>حالة المراجعة:</b> {question.ai_review_status==='human_approved'?'معتمد بشرياً':question.ai_review_status==='needs_human_review'?'بانتظار الاعتماد البشري':question.ai_review_status==='needs_revision'?'يحتاج تعديلاً':question.ai_review_status==='rejected'?'مرفوض':question.ai_review_status||'ملاحظة'} {question.ai_review_notes||''}</div>}
            {question.grading_rubric&&<details><summary>معيار التصحيح</summary><p>{question.grading_rubric}</p></details>}
            <section className="build-center-inline-review">
              <h5><Search size={15}/> مراجعة هذا السؤال ورفع التوصيات</h5>
              <label>الملاحظة المهمة<textarea rows={2} maxLength={3000} value={questionNotes[question.id]||''} onChange={e=>setQuestionNotes(old=>({...old,[question.id]:e.target.value}))} placeholder="حدد موضع الخلل أو الغموض أو التكرار أو ضعف الخيارات..."/></label>
              <label>التوصية أو التعديل المقترح<textarea rows={2} maxLength={3000} value={questionRecommendations[question.id]||''} onChange={e=>setQuestionRecommendations(old=>({...old,[question.id]:e.target.value}))} placeholder="اكتب الإجراء المطلوب لتحسين السؤال ورفع جودته..."/></label>
              <label className="build-center-inline-files"><span><Upload size={15}/> إرفاق ملف أو صورة لهذا السؤال</span><input type="file" multiple accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp" onChange={e=>setQuestionFiles(old=>({...old,[question.id]:Array.from(e.target.files||[])}))}/></label>
              {(questionFiles[question.id]||[]).length>0&&<small>{(questionFiles[question.id]||[]).map(file=>file.name).join('، ')}</small>}
              <button type="button" className="build-center-inline-submit" disabled={!!questionReviewBusy||busy} onClick={()=>void submitQuestionReview(question)}>
                <Send size={15}/>{questionReviewBusy===question.id?'جارٍ الإرسال...':'رفع الملاحظة والتوصية إلى مركز المعالجة'}
              </button>
            </section>
            <div className="build-center-question-actions">
              <button type="button" disabled={busy} onClick={()=>beginQuestionEdit(question)}><FileText size={14}/> تعديل السؤال</button>
              <button type="button" disabled={busy||question.ai_review_status==='human_approved'} onClick={()=>void recordQuestionDecision(question.id,'approved')}><ShieldCheck size={14}/> اعتماد السؤال</button>
              <button type="button" disabled={busy} onClick={()=>void recordQuestionDecision(question.id,'revision_requested')}>طلب تعديل</button>
              <button type="button" disabled={busy} onClick={()=>void recordQuestionDecision(question.id,'rejected')}>رفض السؤال</button>
            </div>
          </article>)}</div></>}
      </section></div>}
    </section>
    <div className="build-center-grid">
      <section className="build-center-card">
        <div className="build-center-card-title"><h3><Send size={18}/> رفع ملاحظة أو توصية جديدة</h3><span>تُسجل باسم المدير</span></div>
        <label>نطاق المراجعة<select value={scope} onChange={e=>setScope(e.target.value)}><option value="question">سؤال محدد</option><option value="model">النموذج كاملاً</option><option value="specialty">التخصص كاملاً (جميع النماذج)</option></select></label>
        {scope==='specialty'?<label>التخصص<select value={reviewSpecialty} onChange={e=>setReviewSpecialty(e.target.value)}><option value="">اختر التخصص</option>{specialtyChoices.map((specialty:string)=><option key={specialty} value={specialty}>{specialtyName(specialty)}</option>)}</select><small>سينشئ النظام طلب معالجة مستقلّاً لكل نموذج تابع للتخصص، وتظهر نتائجه مجمعة في نافذة المعاينة.</small></label>:<label>نموذج الاختبار<select value={testId} onChange={e=>{setTestId(e.target.value);setQuestionId('')}}><option value="">اختر النموذج</option>{tests.map(t=><option key={t.test_id} value={t.test_id}>{t.variant_group?t.variant_group+' — ':''}{t.title}</option>)}</select></label>}
        {scope==='question'&&<label>السؤال<select value={questionId} onChange={e=>setQuestionId(e.target.value)}><option value="">اختر السؤال</option>{questions.map((q:any,i:number)=><option key={q.id} value={q.id}>السؤال {i+1}: {String(q.question_text||'').slice(0,100)}</option>)}</select><small>اختر «النموذج كاملاً» أو انتقل لمعاينة الاختبار لتحديد السؤال.</small></label>}
        <label>تقييم الجودة<select value={rating} onChange={e=>setRating(e.target.value)}><option value="">بدون تقييم رقمي</option><option value="1">1 — ضعيف جداً</option><option value="2">2 — ضعيف</option><option value="3">3 — متوسط</option><option value="4">4 — جيد</option><option value="5">5 — ممتاز</option></select></label>
        <label>الملاحظة الإدارية<textarea rows={4} maxLength={5000} value={note} onChange={e=>setNote(e.target.value)} placeholder="اكتب الخلل أو الملاحظة أو سبب طلب المعالجة..." /></label>
        <label>التوصية أو التعديل المطلوب<textarea rows={3} maxLength={5000} value={suggestion} onChange={e=>setSuggestion(e.target.value)} placeholder="اكتب التوصية أو التعديل المقترح بوضوح..." /></label>
        <label className="build-center-file-picker"><span><Upload size={18}/> إرفاق تقارير أو صور أو مستندات</span><input type="file" multiple accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp" onChange={e=>setFiles(Array.from(e.target.files||[]))}/></label>
        {files.length>0&&<ul className="build-center-file-list">{files.map(f=><li key={f.name}>{f.name} <small>{(f.size/1024/1024).toFixed(2)} MB</small></li>)}</ul>}
        <button className="build-center-primary" type="button" disabled={busy||loading} onClick={()=>void submit()}>{busy?'جارٍ الرفع والحفظ...':'رفع الملاحظة والتوصية'}</button>
      </section>

      <section className="build-center-card build-center-list-card">
        <div className="build-center-card-title"><h3><Filter size={18}/> فلاتر وسجل المعالجة</h3><span>{filtered.length} طلب</span></div>
        <div className="build-center-filters">
          <label><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="ابحث في الملاحظات والنماذج"/></label>
          <select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="all">كل الحالات</option>{Object.entries(statusLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
        </div>
        {loading?<p className="build-center-empty">جارٍ تحميل الطلبات...</p>:!filtered.length?<p className="build-center-empty">لا توجد طلبات تطابق الفلاتر الحالية.</p>:<div className="build-center-workflow-list">{filtered.map(w=>{
          const test=tests.find(t=>t.test_id===w.test_id)
          return <article key={w.id} className="build-center-workflow">
            <header><div><b>{test?.title||'نموذج اختبار'}</b><small>{new Date(w.created_at).toLocaleString('ar')} · {w.review_scope==='question'?'مراجعة سؤال':'مراجعة النموذج'}</small></div><span className={'build-center-status '+(statusClass[w.status]||'pending')}>{statusLabels[w.status]||w.status}</span></header>
            <p>{w.note}</p>{w.suggested_change&&<p><b>التوصية:</b> {w.suggested_change}</p>}
            {w.error_message&&<p className="build-center-error-text">سبب التعذر: {w.error_message}</p>}
            {(attachments[w.id]||[]).length>0&&<div className="build-center-attachments"><b><FileText size={15}/> المرفقات</b>{attachments[w.id].map(file=><button key={file.id} type="button" onClick={()=>void openAttachment(file)}>{file.file_name} ↗</button>)}</div>}
            {w.ai_analysis&&<details className="build-center-analysis"><summary>عرض نتيجة تحليل الذكاء الاصطناعي والمقارنة قبل الاعتماد</summary><p>{w.ai_analysis.summary}</p>
              {Array.isArray(w.ai_analysis.findings)&&w.ai_analysis.findings.map((finding:any,i:number)=><p key={i}><b>{typeof finding==='string'?'ملاحظة':finding.severity||'ملاحظة'}:</b> {typeof finding==='string'?finding:(finding.issue||'')} {typeof finding==='object'&&finding.recommendation?' — '+finding.recommendation:''}</p>)}
              {Array.isArray(w.ai_analysis.question_patches)&&w.ai_analysis.question_patches.map((patch:any,i:number)=>{
                const audit=(auditSnapshots[w.id]||[]).find(item=>item.question_id===patch.question_id)
                const before=audit?.before_snapshot||workflowQuestions[patch.question_id]
                const after=audit?.after_snapshot||patch
                return <article className="build-center-diff" key={patch.question_id||i}>
                  <h4>مقارنة السؤال المقترح {i+1}</h4>
                  <div className="build-center-diff-columns">
                    <section><b>النص الأصلي</b><p>{before?.question_text||'غير متاح'}</p><small>الإجابة: {formatValue(before?.correct_answer)}</small><small>الدرجة: {formatValue(before?.points)} · الزمن: {formatValue(before?.time_limit_seconds)} ثانية</small></section>
                    <section><b>المقترح / النسخة المعدلة</b><p>{after?.question_text||'غير متاح'}</p><small>الإجابة: {formatValue(after?.correct_answer)}</small><small>الدرجة: {formatValue(after?.points)} · الزمن: {formatValue(after?.time_limit_seconds)} ثانية</small></section>
                  </div>
                  <p><b>سبب التعديل:</b> {patch.quality_notes||'لم يذكر سبب تفصيلي.'}</p>
                  {audit&&<span className="build-center-approved"><CheckCircle2 size={14}/> محفوظ في سجل التغييرات والتدقيق</span>}
                </article>
              })}
              <details><summary>البيانات التفصيلية للتحليل</summary><pre>{JSON.stringify(w.ai_analysis,null,2)}</pre></details>
            </details>}
            <footer>
              {w.status==='awaiting_execution_approval'&&<button type="button" disabled={busy} onClick={()=>void startProcessing(w.id)}><Sparkles size={16}/> بدء المعالجة بالذكاء الاصطناعي</button>}
              {w.status==='awaiting_publish_approval'&&<button type="button" disabled={busy} onClick={()=>void approve(w.id,'publish')}>اعتماد تطبيق المقترحات</button>}
              {w.status==='published'&&<button type="button" disabled={busy} onClick={()=>void approve(w.id,'human')}><ShieldCheck size={16}/> الاعتماد البشري النهائي</button>}
              {w.status==='human_approved'&&<span className="build-center-approved"><CheckCircle2 size={16}/> اكتمل الاعتماد البشري</span>}{w.status==='ai_reviewed_no_changes'&&<span className="build-center-approved"><CheckCircle2 size={16}/> اكتملت المراجعة دون تغيير الأسئلة</span>}
            </footer>
          </article>
        })}</div>}
      </section>
    </div>
    <div className="build-center-security"><ShieldCheck size={19}/><span>ضابط أمان: لا تُفعّل الأسئلة المعدلة ولا تُعتمد نتائج المتقدمين تلقائياً. الاعتماد البشري النهائي محصور بحساب مدير المنصة الرسمي، وكل اعتماد يُسجل في سجل التدقيق.</span></div>
  </section>
}
