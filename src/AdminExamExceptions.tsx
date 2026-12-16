import { useEffect, useState } from 'react'

type Props = { supabase: any; applicants: any[] }

const reasonLabels: Record<string,string> = {
  platform_fault: 'خلل تقني في المنصة',
  connectivity_fault: 'انقطاع الاتصال / الشبكة',
  power_outage: 'انقطاع الكهرباء أو الطاقة',
  other: 'سبب طارئ آخر',
}
const statusLabels: Record<string,string> = { active:'نشط', used:'استُخدم', expired:'منتهي', revoked:'ملغي' }

export default function AdminExamExceptions({ supabase, applicants }: Props) {
  const [applicantId,setApplicantId] = useState('')
  const [reason,setReason] = useState('platform_fault')
  const [justification,setJustification] = useState('')
  const [hours,setHours] = useState(24)
  const [rows,setRows] = useState<any[]>([])
  const [loading,setLoading] = useState(false)
  const [busy,setBusy] = useState(false)
  const [notice,setNotice] = useState('')
  const [error,setError] = useState('')
  const [newLink,setNewLink] = useState('')

  const refresh = async () => {
    setLoading(true); setError('')
    const {data,error} = await supabase.rpc('get_admin_exam_exceptions')
    if (error) setError(error.message || 'تعذر تحميل سجل الاستثناءات')
    else setRows(Array.isArray(data) ? data : [])
    setLoading(false)
  }
  useEffect(() => { void refresh() }, [])

  const create = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true); setError(''); setNotice(''); setNewLink('')
    const {data,error} = await supabase.rpc('create_admin_exam_exception', {
      p_applicant_id: applicantId,
      p_reason_code: reason,
      p_justification: justification.trim(),
      p_expiry_hours: hours,
    })
    if (error || !data?.access_token) {
      setError(error?.message || 'تعذر إنشاء رابط الاستثناء')
    } else {
      const url = window.location.origin + '/?token=' + encodeURIComponent(data.access_token)
      setNewLink(url)
      setNotice(data?.message || 'تم إنشاء رابط استثنائي خاص بالمتقدم بنموذج بديل يبدأ من السؤال الأول. أرسل الرابط له مباشرة ولا تنشره في مجموعة عامة.')
      setApplicantId(''); setJustification('')
      await refresh()
    }
    setBusy(false)
  }

  const revoke = async (id: string) => {
    if (!window.confirm('هل تريد إلغاء هذا الرابط فوراً؟ لن يتمكن المتقدم من استخدامه بعد الإلغاء.')) return
    setError(''); setNotice('')
    const {error} = await supabase.rpc('revoke_admin_exam_exception',{p_exception_id:id})
    if (error) setError(error.message || 'تعذر إلغاء الرابط')
    else { setNotice('تم إلغاء الرابط وتسجيل العملية في سجل التدقيق.'); await refresh() }
  }

  const copy = async (url: string) => {
    try { await navigator.clipboard.writeText(url); setNotice('تم نسخ رابط الاستثناء.') }
    catch { window.prompt('انسخ رابط الاستثناء:',url) }
  }

  return <section className="ranking-workspace employee-workspace" dir="rtl">
    <div className="ranking-heading"><div><span className="eyebrow">صلاحية حصرية لمدير المنصة</span><h2>الاستثناءات الطارئة لدخول الاختبار</h2><p>إنشاء رابط مخصص لمتقدم محدد عند وجود عطل أو ظرف طارئ موثق، مع سجل تدقيق وإمكانية الإلغاء.</p></div><button className="secondary-btn" type="button" onClick={()=>void refresh()} disabled={loading}>تحديث السجل</button></div>
    <div className="platform-settings-card">
      <h3>إنشاء استثناء طارئ جديد</h3>
      <p>يجب أن يكون للمتقدم نموذج مخصص. إذا كانت لديه محاولة جارية فسيتم إغلاقها إدارياً مع الاحتفاظ بسجلها، ثم إصدار رابط جديد يبدأ من السؤال الأول بنموذج بديل مختلف فعلياً. لا يشمل ذلك الاختبار الذي تم تسليمه؛ إذ يبقى ضمن مسار إعادة الاختبار والاعتماد المعتاد.</p>
      <form className="platform-settings-fields" onSubmit={create}>
        <label>اختيار المتقدم
          <select value={applicantId} onChange={e=>setApplicantId(e.target.value)} required>
            <option value="">ابحث واختر المتقدم...</option>
            {applicants.map((p:any)=><option key={p.id} value={p.id}>{p.full_name} — {p.job_title || 'بدون تخصص'}</option>)}
          </select>
        </label>
        <label>سبب الاستثناء
          <select value={reason} onChange={e=>setReason(e.target.value)}>
            {Object.entries(reasonLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label>مدة صلاحية الرابط
          <select value={hours} onChange={e=>setHours(Number(e.target.value))}><option value={1}>ساعة واحدة</option><option value={3}>3 ساعات</option><option value={6}>6 ساعات</option><option value={12}>12 ساعة</option><option value={24}>24 ساعة</option><option value={48}>48 ساعة (حد أقصى)</option></select>
        </label>
        <label style={{gridColumn:'1 / -1'}}>المبرر التفصيلي (20 حرفاً على الأقل)
          <textarea rows={4} minLength={20} value={justification} onChange={e=>setJustification(e.target.value)} placeholder="اذكر الخلل الذي واجهه المتقدم، وتاريخه أو ظروفه، وما يثبت أن تعذر الاختبار كان بسبب المنصة..." required />
        </label>
        <button className="primary-btn" type="submit" disabled={busy || !applicantId || justification.trim().length<20}>{busy?'جارٍ إنشاء الرابط والتحقق من الضوابط...':'إنشاء رابط الاستثناء الطارئ'}</button>
      </form>
      {error && <p className="setup-note" role="alert">{error}</p>}
      {notice && <p className="admin-health-note" role="status">{notice}</p>}
      {newLink && <div className="admin-health-note"><b>الرابط الخاص:</b><p style={{overflowWrap:'anywhere',direction:'ltr',textAlign:'left'}}>{newLink}</p><button type="button" className="secondary-btn" onClick={()=>void copy(newLink)}>نسخ الرابط الخاص</button></div>}
    </div>
    <div className="table-card">
      <div className="table-title"><div><h2>سجل الاستثناءات الطارئة</h2><p>لا تظهر الروابط الكاملة بعد استخدامها أو إلغائها.</p></div></div>
      {loading ? <p>جارٍ تحميل السجل...</p> : rows.length===0 ? <p className="empty-answer">لا توجد استثناءات مسجلة.</p> : <div className="table-scroll"><table><thead><tr><th>المتقدم</th><th>السبب</th><th>المبرر</th><th>الإنشاء</th><th>الانتهاء</th><th>الحالة</th><th>الإجراء</th></tr></thead><tbody>
        {rows.map((r:any)=><tr key={r.id}><td>{r.full_name}<small>{r.job_title}</small></td><td>{reasonLabels[r.reason_code]||r.reason_code}</td><td>{r.justification}</td><td>{new Date(r.created_at).toLocaleString('ar')}</td><td>{new Date(r.expires_at).toLocaleString('ar')}</td><td>{statusLabels[r.status]||r.status}</td><td>{r.status==='active' && !r.used_at ? <div style={{display:'flex',gap:6,flexWrap:'wrap'}}><button type="button" className="secondary-btn" onClick={()=>void copy(window.location.origin+'/?token='+encodeURIComponent(r.access_token))}>نسخ الرابط</button><button type="button" className="secondary-btn" onClick={()=>void revoke(r.id)}>إلغاء فوري</button></div> : '—'}</td></tr>)}
      </tbody></table></div>}
    </div>
  </section>
}
