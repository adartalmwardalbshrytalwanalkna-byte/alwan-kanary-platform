import { useEffect, useState } from 'react'
import { ArrowLeft, CheckCircle2, Clock3, FileText, LayoutDashboard, LogOut, ShieldCheck, UserRound } from 'lucide-react'
import { questions } from './data/questions'
import { isSupabaseConfigured, supabase } from './lib/supabase'
import './App.css'

type Screen = 'register' | 'exam' | 'result' | 'dashboard'

function App() {
  const [screen, setScreen] = useState<Screen>('register')
  const [name, setName] = useState('')
  const [nationalId, setNationalId] = useState('')
  const [phone, setPhone] = useState('')
  const [position, setPosition] = useState('محاسب')
  const [current, setCurrent] = useState(0)
  const [answers, setAnswers] = useState<Record<number, number | string>>({})
  const [secondsLeft, setSecondsLeft] = useState(3600)
  const [saveError, setSaveError] = useState('')

  useEffect(() => {
    if (screen !== 'exam') return
    const timer = window.setInterval(() => {
      setSecondsLeft((value) => {
        if (value <= 1) {
          window.clearInterval(timer)
          setScreen('result')
          return 0
        }
        return value - 1
      })
    }, 1000)
    return () => window.clearInterval(timer)
  }, [screen])

  const objectiveScore = questions.reduce((total, question) =>
    question.type !== 'objective' ? total :
      total + (answers[question.id] === question.answer ? question.points : 0), 0)
  const answeredCount = Object.keys(answers).length
  const progress = (answeredCount / questions.length) * 100
  const minutes = Math.floor(secondsLeft / 60)
  const seconds = secondsLeft % 60

  const startExam = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!name.trim() || nationalId.length < 10 || phone.length < 9) return
    setSaveError('')
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.from('applicants').insert({ full_name: name, national_id: nationalId, phone, position })
      if (error) {
        setSaveError('تعذر حفظ بياناتك حالياً. يرجى المحاولة مرة أخرى أو التواصل مع الموارد البشرية.')
        return
      }
    }
    setScreen('exam')
  }

  const submitExam = async () => {
    if (isSupabaseConfigured && supabase) {
      await supabase.from('submissions').insert({
        applicant_name: name,
        national_id: nationalId,
        position,
        objective_score: objectiveScore,
        essay_score: 0,
        total_score: objectiveScore,
        status: 'pending_manual_review',
        answers,
      })
    }
    setScreen('result')
  }

  if (screen === 'dashboard') {
    return (
      <div className="app-shell dashboard-shell" dir="rtl">
        <aside className="sidebar">
          <div className="brand"><div className="brand-mark">أك</div><div><strong>ألوان الكناري</strong><span>بوابة التوظيف</span></div></div>
          <nav>
            <button className="nav-item active"><LayoutDashboard size={19} /> لوحة التحكم</button>
            <button className="nav-item"><UserRound size={19} /> المتقدمون</button>
            <button className="nav-item"><FileText size={19} /> الاختبارات</button>
          </nav>
          <button className="nav-item logout" onClick={() => setScreen('register')}><LogOut size={19} /> خروج</button>
        </aside>
        <main className="dashboard-main">
          <header className="dashboard-header"><div><span>مرحباً بك</span><h1>لوحة الموارد البشرية</h1></div><div className="avatar">HR</div></header>
          <section className="stats-grid">
            <article><span>إجمالي المتقدمين</span><strong>—</strong><small>بانتظار بيانات مباشرة</small></article>
            <article><span>اختبارات مكتملة</span><strong>—</strong><small>بانتظار ربط سجلات الاختبارات</small></article>
            <article><span>تحتاج تصحيحاً</span><strong>—</strong><small>بانتظار ربط التصحيح</small></article>
            <article><span>مقبولون</span><strong>—</strong><small>بانتظار إحصاءات القبول</small></article>
          </section>
          <section className="table-card">
            <div className="table-title"><div><h2>أحدث المتقدمين</h2><p>متابعة نتائج الاختبارات وحالة التصحيح</p></div><button>عرض الكل</button></div>
            <table>
              <thead><tr><th>المتقدم</th><th>الوظيفة</th><th>الدرجة</th><th>الحالة</th><th>التاريخ</th></tr></thead>
              <tbody>
                <tr><td><div className="person"><span>م أ</span><b>محمد أحمد علي</b></div></td><td>محاسب</td><td><b>86 / 100</b></td><td><span className="status success">مقبول</span></td><td>12 ديسمبر 2026</td></tr>
                <tr><td><div className="person"><span>س م</span><b>سارة محمد حسن</b></div></td><td>محاسبة تكاليف</td><td><b>78 / 100</b></td><td><span className="status review">تحت المراجعة</span></td><td>12 ديسمبر 2026</td></tr>
                <tr><td><div className="person"><span>ع ح</span><b>عبدالله خالد</b></div></td><td>محاسب مبيعات</td><td><b>91 / 100</b></td><td><span className="status success">مقبول</span></td><td>11 ديسمبر 2026</td></tr>
              </tbody>
            </table>
          </section>
        </main>
      </div>
    )
  }

  if (screen === 'result') {
    return (
      <div className="app-shell result-shell" dir="rtl">
        <div className="result-card">
          <div className="result-icon"><CheckCircle2 size={38} /></div>
          <span className="eyebrow">تم تسليم الاختبار</span>
          <h1>شكراً لك يا {name}</h1>
          <p>تم حفظ إجاباتك بنجاح. الأسئلة المقالية تحتاج تصحيحاً من قسم الموارد البشرية.</p>
          <div className="score-box"><span>الدرجة الآلية</span><strong>{objectiveScore}<small> / 80</small></strong></div>
          <button className="primary-btn" onClick={() => setScreen('dashboard')}>عرض لوحة الموارد البشرية</button>
        </div>
      </div>
    )
  }

  if (screen === 'exam') {
    const question = questions[current]
    return (
      <div className="exam-shell" dir="rtl">
        <header className="exam-header">
          <div className="brand exam-brand"><div className="brand-mark">أك</div><div><strong>ألوان الكناري</strong><span>اختبار المحاسبة الوظيفي</span></div></div>
          <div className="timer"><Clock3 size={20} /><span>{String(minutes).padStart(2, '0')}:{String(seconds).padStart(2, '0')}</span></div>
          <div className="candidate-mini"><span>{name.slice(0, 1)}</span><div><b>{name}</b><small>{position}</small></div></div>
        </header>
        <main className="exam-main">
          <aside className="question-nav">
            <div className="progress-label"><span>تقدم الاختبار</span><b>{answeredCount} / 50</b></div>
            <div className="progress-track"><div style={{ width: `${progress}%` }} /></div>
            <div className="question-grid">
              {questions.map((item, index) => (
                <button key={item.id} className={`${index === current ? 'current' : ''} ${answers[item.id] !== undefined ? 'answered' : ''}`} onClick={() => setCurrent(index)}>{index + 1}</button>
              ))}
            </div>
          </aside>
          <section className="question-card">
            <div className="question-meta"><span>السؤال {current + 1} من 50</span><span className={question.type === 'essay' ? 'essay-tag' : ''}>{question.type === 'essay' ? 'مقالى • تصحيح يدوي' : 'موضوعي • درجتان'}</span></div>
            <h1>{question.text}</h1>
            {question.type === 'objective' ? (
              <div className="options">
                {question.options?.map((option, index) => (
                  <button key={option} className={answers[question.id] === index ? 'selected' : ''} onClick={() => setAnswers({ ...answers, [question.id]: index })}>
                    <span>{String.fromCharCode(1571 + index)}</span>{option}
                  </button>
                ))}
              </div>
            ) : (
              <textarea value={typeof answers[question.id] === 'string' ? answers[question.id] as string : ''} onChange={(event) => setAnswers({ ...answers, [question.id]: event.target.value })} placeholder="اكتب إجابتك هنا..." />
            )}
            <footer className="question-footer">
              <button className="secondary-btn" disabled={current === 0} onClick={() => setCurrent(current - 1)}>السابق</button>
              {current < questions.length - 1 ? (
                <button className="primary-btn" onClick={() => setCurrent(current + 1)}>السؤال التالي <ArrowLeft size={18} /></button>
              ) : (
                <button className="submit-btn" onClick={submitExam}>تسليم الاختبار</button>
              )}
            </footer>
          </section>
        </main>
      </div>
    )
  }

  return (
    <div className="register-shell" dir="rtl">
      <header className="register-header">
        <div className="brand"><div className="brand-mark">أك</div><div><strong>ألوان الكناري</strong><span>للصناعات الغذائية</span></div></div>
        <button className="hr-link" onClick={() => setScreen('dashboard')}>دخول الموارد البشرية</button>
      </header>
      <main className="register-main">
        <section className="register-visual">
          <div className="visual-overlay" />
          <div className="visual-copy"><span>فرصتك تبدأ هنا</span><h1>انضم إلى فريق <strong>ألوان الكناري</strong></h1><p>اختبر مهاراتك وخطوتك القادمة نحو مستقبل مهني مميز.</p></div>
        </section>
        <section className="register-form-section">
          <form className="register-form" onSubmit={startExam}>
            <div className="form-heading"><span>تسجيل المتقدم</span><h1>أدخل بياناتك للبدء</h1><p>يرجى التأكد من صحة البيانات قبل بدء الاختبار</p></div>
            <label>الاسم الكامل<input value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: محمد أحمد علي" required /></label>
            <label>رقم الهوية الوطنية<input value={nationalId} onChange={(e) => setNationalId(e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="أدخل 10 أرقام" minLength={10} required /></label>
            <label>رقم الجوال<div className="phone-input"><span>+967</span><input value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 9))} placeholder="7xxxxxxxx" minLength={9} required /></div></label>
            <label>الوظيفة المتقدم إليها<select value={position} onChange={(e) => setPosition(e.target.value)}><option>محاسب</option><option>محاسب تكاليف</option><option>محاسب مبيعات</option><option>مدقق مالي</option></select></label>
            <div className="exam-info"><div><Clock3 size={20}/><span><b>60 دقيقة</b><small>مدة الاختبار</small></span></div><div><ShieldCheck size={20}/><span><b>100 درجة</b><small>50 سؤالاً</small></span></div></div>
            {saveError && <p className="setup-note" role="alert">{saveError}</p>}
            {!isSupabaseConfigured && <p className="setup-note">الوضع التجريبي نشط: لن تُحفظ بياناتك في قاعدة بيانات الموارد البشرية.</p>}
            <button className="primary-btn start-btn" type="submit">بدء الاختبار <ArrowLeft size={19} /></button>
          </form>
        </section>
      </main>
    </div>
  )
}

export default App
