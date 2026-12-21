import { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, RefreshCw, ShieldCheck, UserPlus, UserX } from 'lucide-react'
import { supabase } from './lib/supabase'

type AuditorAccess = {
  user_id: string
  employee_code: string | null
  username: string
  display_name: string
  status: string
  permission_scopes: string[]
  approved_at: string | null
  created_at: string
}

export default function PlatformAccess() {
  const [rows, setRows] = useState<AuditorAccess[]>([])
  const [employeeCode, setEmployeeCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!supabase) { setError('تعذر الاتصال بقاعدة البيانات.'); setLoading(false); return }
    setLoading(true)
    const { data, error: queryError } = await supabase
      .from('platform_auditor_access')
      .select('user_id,employee_code,username,display_name,status,permission_scopes,approved_at,created_at')
      .order('created_at', { ascending: false })
    if (queryError) setError('تعذر تحميل سجل الصلاحيات: ' + queryError.message)
    else { setRows((data || []) as AuditorAccess[]); setError('') }
    setLoading(false)
  }, [])

  useEffect(() => { void load() }, [load])

  const setAccess = async (grant: boolean, code: string) => {
    if (!supabase || busy) return
    const normalized = code.trim()
    if (!normalized) { setError('أدخل الرقم الوظيفي أولاً.'); return }
    const message = grant
      ? 'سيتم منح الموظف صلاحية المراسلات الرقابية المحدودة فقط. هل تريد اعتماد ذلك؟'
      : 'سيتم تعليق صلاحية المراقبة لهذا الموظف. هل تريد المتابعة؟'
    if (!window.confirm(message)) return
    setBusy(true); setError(''); setNotice('')
    const { data, error: rpcError } = await supabase.rpc('admin_set_platform_auditor_access', {
      p_employee_code: normalized,
      p_grant: grant,
      p_permission_scopes: grant ? ['audit_correspondence'] : [],
    })
    if (rpcError) setError('تعذر تنفيذ الاعتماد: ' + rpcError.message)
    else {
      setNotice(grant
        ? 'تم اعتماد صلاحية الوصول المحدودة وتسجيل العملية في سجل التدقيق.'
        : 'تم تعليق صلاحية الوصول وتسجيل العملية في سجل التدقيق.')
      setEmployeeCode('')
      await load()
    }
    setBusy(false)
  }

  return <section className="ranking-workspace employee-workspace" dir="rtl">
    <div className="ranking-heading">
      <div><span className="eyebrow">اعتماد حصري لمدير المنصة</span><h2>إدارة صلاحيات الوصول</h2>
        <p>امنح الموظف المسجل صلاحية إضافية محدودة دون تغيير دوره الوظيفي أو صلاحيات حسابه الأساسية.</p>
      </div>
      <button type="button" className="secondary-btn" onClick={() => void load()} disabled={loading || busy}><RefreshCw size={16}/> تحديث السجل</button>
    </div>

    <div className="platform-control-card">
      <div className="platform-settings-card-heading"><span><ShieldCheck size={20}/></span><div><h3>منح صلاحية لموظف</h3>
        <p>يجب أن يكون للموظف حساب معتمد مرتبط برقمه الوظيفي. لا يؤدي هذا الإجراء إلى إنشاء حساب أو تغيير كلمة مروره.</p>
      </div></div>
      <div className="employee-form-grid">
        <label>الرقم الوظيفي للموظف
          <input inputMode="numeric" value={employeeCode} onChange={event => setEmployeeCode(event.target.value.replace(/\\D/g, '').slice(0, 12))} placeholder="أدخل الكود الوظيفي" />
        </label>
        <label>نطاق الوصول المعتمد
          <input value="المراسلات الرقابية الخاصة فقط" readOnly aria-readonly="true" />
        </label>
      </div>
      <div className="dashboard-header-actions">
        <button type="button" className="primary-btn" disabled={busy || !employeeCode.trim()} onClick={() => void setAccess(true, employeeCode)}><UserPlus size={17}/> اعتماد الصلاحية المحدودة</button>
      </div>
      <p className="ranking-disclaimer">لا تتاح حالياً صلاحيات حذف أو تعديل بيانات المتقدمين أو إدارة بنك الاختبارات أو اعتماد قرارات مدير المنصة. أي نطاق إضافي يحتاج تعريفاً واختبارات أمنية واعتماداً مستقلاً.</p>
    </div>

    {(notice || error) && <p role="status" className="setup-note">{error || notice}</p>}
    <div className="ranking-heading"><div><h3>سجل صلاحيات المراقبة</h3><p>يظهر هنا الموظفون الذين سبق منحهم صلاحية أو تعليقها.</p></div></div>
    {loading ? <p>جارٍ تحميل السجل...</p> : rows.length === 0 ? <p className="empty-answer">لا توجد صلاحيات مراقبة مسجلة.</p> :
      <div className="candidate-feedback-admin-list">{rows.map(row => <article key={row.user_id}>
        <header><b>{row.display_name} — {row.employee_code || 'دون كود وظيفي'}</b>
          <small>{row.status === 'active' ? 'نشطة' : row.status === 'pending' ? 'بانتظار الاعتماد' : 'معلقة'}</small>
        </header>
        <p><b>اسم المستخدم:</b> {row.username}</p>
        <p><b>الصلاحية:</b> {row.permission_scopes?.includes('audit_correspondence') ? 'المراسلات الرقابية الخاصة' : 'لا توجد صلاحيات نشطة'}</p>
        <p><b>آخر اعتماد:</b> {row.approved_at ? new Date(row.approved_at).toLocaleString('ar') : '—'}</p>
        <div className="dashboard-header-actions">
          {row.status === 'active'
            ? <button type="button" className="secondary-btn" disabled={busy} onClick={() => void setAccess(false, row.employee_code || '')}><UserX size={16}/> تعليق الصلاحية</button>
            : <button type="button" className="primary-btn" disabled={busy || !row.employee_code} onClick={() => void setAccess(true, row.employee_code || '')}><CheckCircle2 size={16}/> إعادة التفعيل</button>}
        </div>
      </article>)}</div>}
  </section>
}
