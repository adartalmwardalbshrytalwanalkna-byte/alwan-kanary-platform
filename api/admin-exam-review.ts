import type { VercelRequest, VercelResponse } from '@vercel/node'

const MODEL = 'openai/gpt-4.1-mini'
const json = (res: VercelResponse, status: number, body: unknown) =>
  res.status(status).setHeader('Cache-Control', 'no-store').json(body)

async function rest<T>(url: string, anon: string, token: string, path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: anon,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  })
  const text = await response.text()
  if (!response.ok) throw new Error(`Supabase request failed (${response.status}): ${text.slice(0, 400)}`)
  return (text ? JSON.parse(text) : null) as T
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' })
  const origin = req.headers.origin
  const host = req.headers.host
  if (origin && host && new URL(origin).host !== host) return json(res, 403, { error: 'Cross-origin request rejected' })

  const auth = req.headers.authorization || ''
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : ''
  if (!token) return json(res, 401, { error: 'جلسة مدير المنصة مطلوبة.' })

  const supabaseUrl = process.env.VITE_SUPABASE_URL
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY
  const gatewayToken = process.env.VERCEL_OIDC_TOKEN
  if (!supabaseUrl || !anonKey) return json(res, 503, { error: 'إعدادات قاعدة بيانات بيئة المعاينة غير مكتملة.' })
  if (!gatewayToken) return json(res, 503, { error: 'مصادقة Vercel AI Gateway غير متاحة في هذه البيئة. لم يتم تشغيل أي تعديل.' })

  try {
    const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
    })
    if (!userResponse.ok) return json(res, 401, { error: 'انتهت جلسة الدخول أو تعذر التحقق منها.' })
    const user = await userResponse.json()
    if (user?.app_metadata?.role !== 'admin') return json(res, 403, { error: 'هذه العملية متاحة لمدير المنصة المعتمد فقط.' })

    const workflowId = String(req.body?.workflowId || '')
    if (!/^[0-9a-f-]{36}$/i.test(workflowId)) return json(res, 400, { error: 'معرّف طلب المراجعة غير صالح.' })

    const workflows = await rest<any[]>(supabaseUrl, anonKey, token,
      `exam_admin_review_workflows?id=eq.${encodeURIComponent(workflowId)}&select=id,status,execution_approved_by,template_id,question_id,review_scope,note,suggested_change`)
    const workflow = workflows?.[0]
    if (!workflow || workflow.status !== 'ai_processing' || workflow.execution_approved_by !== user.id) {
      return json(res, 409, { error: 'الطلب لم يحصل على موافقة بدء المعالجة من حسابك أو أن حالته تغيرت.' })
    }

    const templates = await rest<any[]>(supabaseUrl, anonKey, token,
      `exam_templates?id=eq.${workflow.template_id}&select=id,title_ar,specialty_id,difficulty_level,variant_number`)
    const template = templates?.[0]
    if (!template) return json(res, 404, { error: 'نموذج الاختبار غير موجود.' })
    const specialties = await rest<any[]>(supabaseUrl, anonKey, token,
      `exam_specialties?id=eq.${template.specialty_id}&select=id,name_ar,description_ar`)
    const links = await rest<any[]>(supabaseUrl, anonKey, token,
      `exam_template_questions?template_id=eq.${workflow.template_id}&select=question_id,display_order,time_limit_seconds,points_override&order=display_order.asc`)
    const selectedLinks = workflow.question_id ? links.filter(x => x.question_id === workflow.question_id) : links
    if (!selectedLinks.length) return json(res, 422, { error: 'لم يتم العثور على أسئلة مرتبطة بالنموذج.' })
    const ids = selectedLinks.map(x => x.question_id)
    const questions = await rest<any[]>(supabaseUrl, anonKey, token,
      `exam_question_bank?id=in.(${ids.join(',')})&select=id,question_code,question_text,options,correct_option_index,model_answer,explanation,difficulty,points,time_limit_seconds,ambiguity_status,quality_notes,cognitive_skill&order=question_code.asc`)
    if (!questions.length) return json(res, 422, { error: 'تعذر تحميل بنك الأسئلة الخاص بالنموذج.' })

    const prompt = {
      task: 'مراجعة جودة نموذج اختبار وظيفي عربي واقتراح تعديلات دقيقة للأسئلة التي تحتاج تعديلاً فقط.',
      specialty: specialties?.[0]?.name_ar || 'غير محدد',
      specialty_description: specialties?.[0]?.description_ar || '',
      template: { title: template.title_ar, difficulty_level: template.difficulty_level, variant_number: template.variant_number },
      administrator_note: workflow.note,
      suggested_change: workflow.suggested_change || '',
      scope: workflow.review_scope,
      questions: questions.map(q => ({
        question_id: q.id, question_code: q.question_code, question_text: q.question_text,
        options: q.options, correct_option_index: q.correct_option_index, model_answer: q.model_answer,
        explanation: q.explanation, difficulty: q.difficulty, points: q.points,
        time_limit_seconds: q.time_limit_seconds, ambiguity_status: q.ambiguity_status,
        quality_notes: q.quality_notes, cognitive_skill: q.cognitive_skill,
      })),
      output_contract: {
        summary: 'ملخص عربي موجز',
        risk_level: 'low|medium|high|critical',
        findings: ['ملاحظات الجودة المحددة'],
        question_patches: [{
          question_id: 'UUID من الأسئلة المدخلة فقط',
          question_text: 'نص عربي واضح ودقيق لا يقل عن 20 حرفاً',
          options: ['أربعة خيارات متميزة فقط'],
          correct_option_index: 0,
          model_answer: 'الإجابة النموذجية',
          explanation: 'تفسير علمي أو مهني موجز',
          difficulty: 'basic|intermediate|advanced|expert',
          points: 1,
          time_limit_seconds: 60,
          quality_notes: 'سبب التعديل وما يحتاج تحققاً بشرياً',
        }],
      },
    }

    const aiResponse = await fetch('https://ai-gateway.vercel.sh/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${gatewayToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0.15,
        max_tokens: 12000,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'أنت خبير مراجعة اختبارات توظيف مهنية. لا تخترع تخصصاً أو حقائق. لا تغير سؤالاً إلا عند وجود سبب واضح في ملاحظة الإدارة أو عيب موضوعي. حافظ على المعنى المهني، اجعل لكل سؤال موضوعي أربعة بدائل متقاربة ومعقولة وإجابة واحدة فقط قابلة للدفاع. لا تضع نمطاً ثابتاً لموضع الإجابة الصحيحة. لا تنشر ولا تطبق أي تغيير؛ أنت تنتج مقترحات للمراجعة البشرية فقط. أعد JSON صالحاً فقط بالمفاتيح المطلوبة. لا تضع أي تعليمات تشغيلية أو SQL.' },
          { role: 'user', content: JSON.stringify(prompt) },
        ],
      }),
    })
    const aiText = await aiResponse.text()
    if (!aiResponse.ok) throw new Error(`AI Gateway returned ${aiResponse.status}: ${aiText.slice(0, 500)}`)
    const aiPayload = JSON.parse(aiText)
    const content = aiPayload?.choices?.[0]?.message?.content
    if (typeof content !== 'string') throw new Error('لم يرجع مزود الذكاء الاصطناعي نتيجة نصية.')
    const analysis = JSON.parse(content)
    if (!Array.isArray(analysis.question_patches) || typeof analysis.summary !== 'string') {
      throw new Error('نتيجة الذكاء الاصطناعي لا تطابق مخطط المراجعة المطلوب.')
    }
    const allowedIds = new Set(ids)
    for (const patch of analysis.question_patches) {
      if (!allowedIds.has(patch.question_id)) throw new Error('تحتوي نتيجة الذكاء الاصطناعي على سؤال خارج النموذج.')
      if (typeof patch.question_text !== 'string' || patch.question_text.trim().length < 20) throw new Error('صياغة سؤال مقترح غير مكتملة.')
      if (!Array.isArray(patch.options) || patch.options.length !== 4) throw new Error('أحد الأسئلة المقترحة لا يحتوي أربعة خيارات.')
      if (!Number.isInteger(patch.correct_option_index) || patch.correct_option_index < 0 || patch.correct_option_index > 3) throw new Error('مفتاح الإجابة المقترح غير صالح.')
    }

    const saved = await fetch(`${supabaseUrl}/rest/v1/rpc/save_exam_review_ai_analysis`, {
      method: 'POST',
      headers: { apikey: anonKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_workflow_id: workflowId, p_analysis: analysis, p_model: MODEL }),
    })
    const savedText = await saved.text()
    if (!saved.ok) throw new Error(`تعذر حفظ نتيجة التحليل: ${savedText.slice(0, 400)}`)
    return json(res, 200, { success: true, model: MODEL, analysis })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'حدث خطأ غير معروف أثناء المعالجة.'
    try {
      await fetch(`${supabaseUrl}/rest/v1/rpc/fail_exam_review_ai_analysis`, {
        method: 'POST',
        headers: { apikey: anonKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_workflow_id: String(req.body?.workflowId || ''), p_error: message.slice(0, 500) }),
      })
    } catch { /* preserve the original failure */ }
    return json(res, 502, { error: message })
  }
}
