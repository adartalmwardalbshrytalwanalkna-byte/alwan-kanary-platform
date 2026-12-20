const MODEL = 'gemini-3.8-flash'
const SUPABASE_URL = process.env.VITE_SUPABASE_URL || 'https://orcfuwzzxynflncydnig.supabase.co'
const ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY || ''
const json = (res: any, status: number, body: unknown) => res.status(status).setHeader('Cache-Control','no-store').json(body)

async function rpc(name: string, token: string, args: Record<string, unknown>) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method:'POST',
    headers:{ apikey:ANON_KEY, Authorization:`Bearer ${token}`, 'Content-Type':'application/json' },
    body:JSON.stringify(args),
  })
  const body = await response.text()
  if (!response.ok) throw new Error(`${name} failed (${response.status}): ${body.slice(0,400)}`)
  return body ? JSON.parse(body) : null
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') return json(res,405,{error:'Method not allowed'})
  const origin=req.headers.origin, host=req.headers.host
  if (origin && host && new URL(origin).host!==host) return json(res,403,{error:'Cross-origin request rejected'})
  const auth=req.headers.authorization||''
  const token=auth.startsWith('Bearer ')?auth.slice(7):''
  if (!token) return json(res,401,{error:'جلسة مدير المنصة مطلوبة.'})
  if (!ANON_KEY) return json(res,503,{error:'إعداد مفتاح Supabase العام غير مكتمل في Vercel.'})
  const geminiApiKey=process.env.GEMINI_API_KEY
  if (!geminiApiKey) return json(res,503,{error:'مفتاح Gemini غير مهيأ في بيئة Production على Vercel.'})
  try {
    const userResponse=await fetch(`${SUPABASE_URL}/auth/v1/user`,{headers:{apikey:ANON_KEY,Authorization:`Bearer ${token}`}})
    if (!userResponse.ok) return json(res,401,{error:'تعذر التحقق من جلسة المدير.'})
    const user=await userResponse.json()
    if (user?.app_metadata?.role!=='admin') return json(res,403,{error:'هذه الخدمة مخصصة لمدير المنصة.'})
    const workflowId=String(req.body?.workflowId||'')
    if (!/^[0-9a-f-]{36}$/i.test(workflowId)) return json(res,400,{error:'معرّف المراجعة غير صالح.'})
    const context=await rpc('get_admin_exam_ai_review_context',token,{p_workflow_id:workflowId})
    const workflow=context.workflow, questions=context.questions||[]
    const prompt={
      task:'مراجعة جودة أسئلة اختبار توظيف مهني عربي واقتراح تعديلات للأسئلة التي بها عيب واضح فقط.',
      test:{title:context.test.title,description:context.test.description,variant:context.test.variant_number},
      admin_note:workflow.note,suggested_change:workflow.suggested_change||'',scope:workflow.review_scope,
      questions:questions.map((q:any)=>({question_id:q.id,text:q.question_text,type:q.question_type,options:q.options,correct_answer:q.correct_answer,points:q.points,time_limit_seconds:q.time_limit_seconds,difficulty:q.difficulty_level,manual_grading:q.requires_manual_grading,rubric:q.grading_rubric})),
      output_contract:{summary:'ملخص عربي',risk_level:'low|medium|high|critical',findings:['نتائج المراجعة'],question_patches:[{question_id:'UUID من الأسئلة المرسلة فقط',question_text:'نص عربي لا يقل عن 20 حرفاً',options:['أربعة بدائل فقط'],correct_answer:'القيمة الصحيحة المطابقة لصيغة الجدول',points:1,time_limit_seconds:60,quality_notes:'سبب التعديل'}]}
    }
    const ai=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,{method:'POST',headers:{'x-goog-api-key':geminiApiKey,'Content-Type':'application/json'},body:JSON.stringify({
      systemInstruction:{parts:[{text:'أنت خبير مراجعة اختبارات توظيف مهني باللغة العربية. اعتمد فقط على البيانات المقدمة. لا تخترع معلومات. لا تقترح تغييراً بلا سبب واضح. لا تغير الإجابة الصحيحة إلا إذا أمكن تبريرها من السؤال والخيارات. لا تطبق أي تعديل بنفسك. أعد JSON صالحاً فقط.'}]},
      contents:[{role:'user',parts:[{text:JSON.stringify(prompt)}]}],
      generationConfig:{temperature:0.15,maxOutputTokens:12000,responseMimeType:'application/json'}
    })})
    const raw=await ai.text()
    if (!ai.ok) throw new Error(`Gemini API ${ai.status}: ${raw.slice(0,400)}`)
    const payload=JSON.parse(raw)
    const content=payload?.candidates?.[0]?.content?.parts?.map((part:any)=>part.text||'').join('').trim()
    const analysis=typeof content==='string'&&content?JSON.parse(content):null
    if (!analysis || !Array.isArray(analysis.question_patches) || typeof analysis.summary!=='string') throw new Error('نتيجة الذكاء الاصطناعي لا تطابق المخطط المطلوب.')
    const sourceQuestions=new Map(questions.map((q:any)=>[q.id,q]))
    for (const p of analysis.question_patches) {
      const source:any=sourceQuestions.get(p.question_id)
      if (!source) throw new Error('تتضمن النتيجة سؤالاً خارج النموذج.')
      if (typeof p.question_text!=='string'||p.question_text.trim().length<20) throw new Error('صياغة سؤال غير مكتملة.')
      if (source.question_type==='multiple_choice') {
        if (!Array.isArray(p.options)||p.options.length!==4) throw new Error('يجب أن يحتوي السؤال الموضوعي على أربعة خيارات.')
      } else {
        // Written/essay questions do not have selectable options.
        p.options=Array.isArray(p.options)?p.options:(source.options||[])
      }
      if (p.correct_answer===undefined||p.correct_answer===null||String(p.correct_answer).trim()==='') throw new Error('الإجابة النموذجية أو معيار التصحيح مطلوب.')
      if (!(Number(p.points)>0&&Number(p.points)<=100)) throw new Error('درجة السؤال المقترحة غير صالحة.')
      if (!Number.isInteger(Number(p.time_limit_seconds))||Number(p.time_limit_seconds)<10||Number(p.time_limit_seconds)>1800) throw new Error('زمن السؤال المقترح غير صالح.')
    }
    await rpc('save_admin_exam_ai_review_analysis',token,{p_workflow_id:workflowId,p_analysis:analysis,p_model:MODEL})
    return json(res,200,{success:true,model:MODEL,analysis})
  } catch (error) {
    const message=error instanceof Error?error.message:'حدث خطأ غير معروف.'
    try { await rpc('fail_admin_exam_ai_review',token,{p_workflow_id:String(req.body?.workflowId||''),p_error:message.slice(0,500)}) } catch {}
    return json(res,502,{error:message})
  }
}
