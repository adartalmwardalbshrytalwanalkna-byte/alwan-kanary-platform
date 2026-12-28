import { lazy, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, CheckCircle2, Clock3, FileText, LayoutDashboard, LogOut, Settings2, ShieldCheck, UserRound, UserPlus, IdCard, Database, Activity, Users, Download, RefreshCw, BarChart3, Filter, Printer, FileSpreadsheet, ClipboardList, BriefcaseBusiness, CalendarDays, FileSignature, MessageSquareWarning, Building2, ShieldAlert, MessageSquareText, SlidersHorizontal, ClipboardCheck, Layers3, Siren, Bell, BellRing, X, Send, Search } from 'lucide-react'
import { isSupabaseConfigured, supabase } from './lib/supabase'
import PlatformAccess from './PlatformAccess'
import PlatformAuditorPortal from './PlatformAuditorPortal'
import PlatformCorrespondenceAdmin from './PlatformCorrespondenceAdmin'
import { COMPANY_LOGO_DATA_URI } from './companyLogo'
import './App.css'
const LeaveManagement = lazy(() => import('./LeaveManagementV2'))
const BuildCenter = lazy(() => import('./BuildCenter'))

type Screen = 'home' | 'portal' | 'employeeSignup' | 'employeeVerify' | 'employeeHome' | 'register' | 'exam' | 'result' | 'candidateReview' | 'login' | 'reset' | 'dashboard' | 'link' | 'auditor'
type PlatformSettings = {
  company_name: string
  platform_title: string
  support_phone: string
  support_email: string
  registration_open: boolean
  maintenance_mode: boolean
  announcement: string
  default_exam_duration_minutes: number
  notifications_enabled: boolean
  allow_pwa_install: boolean
}
const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  company_name: 'شركة ألوان الكناري للصناعات الغذائية',
  platform_title: 'منصة ألوان الكناري للتوظيف',
  support_phone: '778901496',
  support_email: '',
  registration_open: true,
  maintenance_mode: false,
  announcement: '',
  default_exam_duration_minutes: 60,
  notifications_enabled: true,
  allow_pwa_install: true,
}
function displayText(value: any, fallback = '—'): string {
  if (value === null || value === undefined || value === '') return fallback
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (Array.isArray(value)) return value.map((item) => displayText(item, '')).filter(Boolean).join('، ')
  if (typeof value === 'object') {
    if (typeof value.text === 'string') return value.text
    if (typeof value.label === 'string') return value.label
    if (typeof value.name === 'string') return value.name
    try { return JSON.stringify(value) } catch { return fallback }
  }
  return fallback
}

type ExamQuestion = {
  id: string
  type: 'objective' | 'essay'
  text: string
  options?: Array<string | { id?: string; text?: string; label?: string }>
  points: number
  timeLimitSeconds?: number
}

const OBJECTIVE_QUESTION_SECONDS = 45
const ESSAY_QUESTION_SECONDS = 240

function normalizeExamQuestion(question: ExamQuestion, attemptId: string): ExamQuestion {
  const limit = question.type === 'essay' ? ESSAY_QUESTION_SECONDS : OBJECTIVE_QUESTION_SECONDS
  const options = Array.isArray(question.options) ? [...question.options] : undefined
  if (options && question.type === 'objective') {
    // Stable per attempt: order does not jump on React re-renders, but differs between attempts.
    const hash = (value: string) => {
      let result = 2166136261
      for (let i = 0; i < value.length; i++) result = Math.imul(result ^ value.charCodeAt(i), 16777619)
      return result >>> 0
    }
    options.sort((a, b) => hash(attemptId + ':' + question.id + ':' + displayText(a)) - hash(attemptId + ':' + question.id + ':' + displayText(b)))
  }
  return { ...question, options, timeLimitSeconds: limit }
}

function reportEscape(value: any): string {
  if (value === null || value === undefined || value === '') return '—'
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

function buildAttemptReport(person: any, attempt: any, managerCopy = false): string {
  const responses = Array.isArray(attempt?.responses) ? attempt.responses : []
  const rows = responses.map((answer: any, index: number) => {
    const options = Array.isArray(answer.options) ? '<p><b>الخيارات:</b> ' + answer.options.map((x: any) => reportEscape(typeof x === 'string' ? x : JSON.stringify(x))).join(' | ') + '</p>' : ''
    return '<section class="question"><h3>السؤال ' + (index + 1) + ': ' + reportEscape(answer.question_text) + '</h3>' +
      '<p><b>نوع السؤال:</b> ' + reportEscape(answer.question_type) + '　 <b>الدرجة الكاملة:</b> ' + reportEscape(answer.question_points) + '</p>' + options +
      '<p><b>إجابة المتقدم:</b> ' + reportEscape(typeof answer.answer === 'string' ? answer.answer : JSON.stringify(answer.answer ?? 'لم يقدم إجابة')) + '</p>' +
      '<p><b>الإجابة الصحيحة / النموذجية:</b> ' + reportEscape(typeof answer.correct_answer === 'string' ? answer.correct_answer : JSON.stringify(answer.correct_answer ?? '—')) + '</p>' +
      '<p><b>الدرجة المستحقة:</b> ' + reportEscape(answer.awarded_points ?? 0) + ' / ' + reportEscape(answer.question_points ?? 0) + '　 <b>التقييم:</b> ' + (answer.is_correct === true ? 'صحيح' : answer.is_correct === false ? 'غير صحيح' : 'تقييم يدوي') + '</p>' +
      (answer.reviewer_feedback ? '<p><b>ملاحظة المصحح:</b> ' + reportEscape(answer.reviewer_feedback) + '</p>' : '') +
      (managerCopy && answer.grading_rubric ? '<p><b>معايير التصحيح:</b> ' + reportEscape(answer.grading_rubric) + '</p>' : '') + '</section>'
  }).join('')
  const score = Number(attempt?.total_score ?? 0)
  const total = Number(attempt?.total_points ?? 0)
  const percent = total > 0 ? (score / total * 100).toFixed(2) : '0.00'
  const title = managerCopy ? 'تقرير تقييم واختبار متقدم - نسخة المدير المباشر' : 'تقرير نتيجة الاختبار - نسخة المتقدم'
  return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>' + title + '</title><style>' +
    'body{font-family:Arial,"Tahoma",sans-serif;color:#202a24;line-height:1.8;margin:28px}header{text-align:center;border-bottom:3px solid #c9152b;padding-bottom:16px;margin-bottom:22px}h1{font-size:23px;color:#a51227}h2{font-size:18px;color:#a51227}.meta{display:grid;grid-template-columns:1fr 1fr;gap:8px;background:#f5f7f5;padding:14px;border-radius:8px}.meta p{margin:3px}.score{display:flex;justify-content:space-around;background:#fff8e9;padding:16px;margin:18px 0;border:1px solid #e6d5ae;border-radius:8px}.question{border:1px solid #ddd;padding:14px;margin:12px 0;page-break-inside:avoid}.question h3{color:#263b30;margin-top:0}.sign{display:flex;justify-content:space-between;margin-top:45px}.muted{color:#666;font-size:12px}@media print{body{margin:12mm}.question{break-inside:avoid}}</style></head><body>' +
    '<header class="official-letterhead"><img src=\''+COMPANY_LOGO_DATA_URI+'\' alt="شعار شركة ألوان الكناري للصناعات الغذائية" style="width:132px;height:132px;object-fit:contain;display:block;margin:0 auto 8px"/><h1>شركة ألوان الكناري للصناعات الغذائية</h1><h2>إدارة الموارد البشرية</h2><h2>قسم التسجيل والقبول</h2><p>محافظة إب – السحول – نقطة الأميرة – طريق شعب يافع</p><p>للتواصل والاستفسار: 778901496</p><h2>' + title + '</h2><p>وثيقة تقييم وظيفي رسمية</p></header>' +
    '<div class="meta"><p><b>اسم المتقدم:</b> ' + reportEscape(person?.full_name) + '</p><p><b>الوظيفة:</b> ' + reportEscape(person?.job_title) + '</p><p><b>رقم الملف:</b> ' + reportEscape(person?.id) + '</p><p><b>النموذج:</b> ' + reportEscape(attempt?.test_title || 'الاختبار الوظيفي') + '</p><p><b>تاريخ التسليم:</b> ' + reportEscape(attempt?.submitted_at ? new Date(attempt.submitted_at).toLocaleString('ar') : '—') + '</p><p><b>حالة التصحيح:</b> ' + (attempt?.status === 'completed' ? 'مكتمل ومعتمد آلياً/يدوياً' : 'قيد المراجعة') + '</p></div>' +
    '<div class="score"><div><b>النتيجة النهائية</b><br>' + score + ' / ' + total + '</div><div><b>النسبة المئوية</b><br>' + percent + '%</div><div><b>عدد الأسئلة</b><br>' + responses.length + '</div></div>' +
    (managerCopy ? '<h2>ملخص الموارد البشرية</h2><p><b>حالة الترشيح:</b> ' + reportEscape(person?.hiring_status) + '</p><p><b>ملاحظات الإدارة الداخلية:</b> ' + reportEscape(person?.admin_notes) + '</p>' : '') +
    '<h2>تفاصيل الأسئلة والإجابات والتصحيح</h2>' + (rows || '<p>لا توجد إجابات مسجلة.</p>') +
    '<div class="sign"><span>المصحح: __________________</span><span>المدير المباشر: __________________</span><span>التوقيع: __________</span></div><p class="muted">تم إنشاء هذا التقرير من منصة الموارد البشرية - شركة ألوان الكناري للصناعات الغذائية.</p></body></html>'
}

function openPrintDocument(html: string) {
  const w = window.open('', '_blank')
  if (!w) return false
  w.document.open(); w.document.write(html); w.document.close()
  const print = () => { w.focus(); w.print() }
  const logo = w.document.querySelector('img') as HTMLImageElement | null
  if (logo && !logo.complete) { logo.onload = print; logo.onerror = print } else window.setTimeout(print, 180)
  return true
}

function buildApplicantsReport(title: string, applicants: any[]): string {
  const rows = applicants.map((p:any,i:number)=>'<tr><td>'+(i+1)+'</td><td>'+reportEscape(p.full_name)+'</td><td>'+reportEscape(p.job_title)+'</td><td>'+reportEscape(p.total_score ?? '—')+'</td><td>'+reportEscape(p.total_points ?? '—')+'</td><td>'+reportEscape(p.attempt_status)+'</td><td>'+reportEscape(p.hiring_status)+'</td></tr>').join('')
  return '<!doctype html><html lang=\"ar\" dir=\"rtl\"><head><meta charset=\"utf-8\"><title>'+reportEscape(title)+'</title><style>body{font-family:Arial,Tahoma,sans-serif;margin:24px;color:#222;line-height:1.8}header{text-align:center;border-bottom:3px solid #c9152b;padding-bottom:12px;margin-bottom:20px}header img{width:118px;height:118px;object-fit:contain}h1,h2{color:#a51227}table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #ddd;padding:7px;text-align:right}th{background:#f7e9eb} @media print{body{margin:12mm}}</style></head><body><header><img src=\"'+COMPANY_LOGO_DATA_URI+'\" alt=\"شعار الشركة\"><h1>شركة ألوان الكناري للصناعات الغذائية</h1><h2>إدارة الموارد البشرية</h2><h2>'+reportEscape(title)+'</h2><p>تاريخ الإصدار: '+new Date().toLocaleString('ar')+'</p></header><p>عدد السجلات: '+applicants.length+'</p><table><thead><tr><th>م</th><th>اسم المتقدم</th><th>الوظيفة</th><th>الدرجة</th><th>الكلية</th><th>حالة الاختبار</th><th>قرار التوظيف</th></tr></thead><tbody>'+rows+'</tbody></table></body></html>'
}

function buildIndividualApplicantReport(person: any): string {
  const fields: Array<[string, any]> = [
    ['رقم الهوية',person?.national_id],['رقم الجوال',person?.phone],['البريد الإلكتروني',person?.email],
    ['الوظيفة',person?.job_title],['المدينة',person?.city],['العنوان',person?.address],
    ['تاريخ الميلاد',person?.date_of_birth],['الجنس',person?.gender],['الحالة الاجتماعية',person?.marital_status],
    ['المؤهل',person?.qualification],['التخصص',person?.major],['الجامعة',person?.university],
    ['سنة التخرج',person?.graduation_year],['سنوات الخبرة',person?.experience_years],
    ['جهة العمل السابقة',person?.previous_employer],['المهارات',person?.skills],['اللغات',person?.languages],
    ['الراتب المتوقع',person?.expected_salary],['تاريخ التوفر للمباشرة',person?.availability_date],
    ['ملاحظات المتقدم',person?.application_notes],['قرار التوظيف',person?.hiring_status],['ملاحظات الإدارة',person?.admin_notes]
  ];
  const profile = fields.map(([k,v])=>'<div><b>'+reportEscape(k)+'</b><span>'+reportEscape(v)+'</span></div>').join('');
  const docs = (person?.documents||[]).map((d:any)=>'<li>'+reportEscape(d.file_name||d.document_type||'مرفق')+' — '+reportEscape(d.document_type)+'</li>').join('') || '<li>لا توجد مرفقات مسجلة.</li>';
  const attempts = (person?.attempts||[]).map((a:any,i:number)=>{
    const answers=(a.responses||[]).map((r:any,j:number)=>'<section class="question"><b>السؤال '+(j+1)+': '+reportEscape(r.question_text)+'</b><p>إجابة المتقدم: '+reportEscape(r.answer)+'</p><p>الإجابة النموذجية: '+reportEscape(r.correct_answer)+'</p><p>الدرجة: '+reportEscape(r.awarded_points??0)+' / '+reportEscape(r.question_points??0)+' — '+(r.is_correct===true?'صحيح':r.is_correct===false?'غير صحيح':'قيد المراجعة')+'</p>'+(r.reviewer_feedback?'<p>ملاحظة المصحح: '+reportEscape(r.reviewer_feedback)+'</p>':'')+'</section>').join('');
    return '<section><h2>المحاولة '+(i+1)+' — '+reportEscape(a.test_title||'اختبار وظيفي')+'</h2><p>الحالة: '+reportEscape(a.status)+' | الدرجة: '+reportEscape(a.total_score??0)+' / '+reportEscape(a.total_points??0)+' | النسبة: '+(Number(a.total_points)>0?(Number(a.total_score||0)/Number(a.total_points)*100).toFixed(2)+'%':'—')+'</p><p>البدء: '+reportEscape(a.started_at?new Date(a.started_at).toLocaleString('ar'):'—')+' | التسليم: '+reportEscape(a.submitted_at?new Date(a.submitted_at).toLocaleString('ar'):'لم يسلّم')+'</p>'+answers+'</section>';
  }).join('') || '<p>لا توجد محاولات اختبار مسجلة.</p>';
  return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>الملف الفردي - '+reportEscape(person?.full_name)+'</title><style>body{font-family:Arial,Tahoma,sans-serif;margin:24px;color:#222;line-height:1.8}header{text-align:center;border-bottom:3px solid #c9152b;padding-bottom:14px;margin-bottom:20px}header img{width:120px;height:120px;object-fit:contain}.profile{display:grid;grid-template-columns:1fr 1fr;gap:8px}.profile div{border:1px solid #ddd;padding:8px;border-radius:6px;display:flex;flex-direction:column}.profile b{color:#9e1528;font-size:12px}.question{border:1px solid #ddd;padding:10px;margin:8px 0;break-inside:avoid}h1,h2{color:#a51227} @media print{body{margin:12mm}}</style></head><body><header><img src="'+COMPANY_LOGO_DATA_URI+'" alt="شعار الشركة"><h1>شركة ألوان الكناري للصناعات الغذائية</h1><h2>إدارة الموارد البشرية — التقرير الفردي الشامل</h2><p>'+reportEscape(person?.full_name)+' | '+reportEscape(person?.job_title)+'</p><p>رقم الملف: '+reportEscape(person?.id)+' | تاريخ التقرير: '+new Date().toLocaleString('ar')+'</p></header><h2>البيانات الشخصية والوظيفية</h2><div class="profile">'+profile+'</div><h2>المرفقات المسجلة</h2><ul>'+docs+'</ul><h2>سجل الاختبارات والتصحيح التفصيلي</h2>'+attempts+'</body></html>';
}


function ScreenNavigation({ onBack, onHome, onExit, backLabel = 'رجوع', exitLabel = 'خروج' }: { onBack?: () => void; onHome: () => void; onExit?: () => void; backLabel?: string; exitLabel?: string }) {
  return <nav className="screen-navigation" aria-label="التنقل بين شاشات المنصة">
    {onBack && <button type="button" onClick={onBack}><ArrowRight size={17}/><span>{backLabel}</span></button>}
    <button type="button" onClick={onHome}><LayoutDashboard size={17}/><span>الرئيسية</span></button>
    <button type="button" className="screen-navigation-exit" onClick={onExit || onHome}><LogOut size={17}/><span>{exitLabel}</span></button>
  </nav>
}

function App() {
  const [screen, setScreen] = useState<Screen>('home')
  const [name, setName] = useState('')
  const [nationalId, setNationalId] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [registrationNotice, setRegistrationNotice] = useState('')
  const [registrationLoading, setRegistrationLoading] = useState(false)
  const [pushNotice, setPushNotice] = useState('')
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [notificationPrefs, setNotificationPrefs] = useState({enabled:true,applicant_new:true,exam_retake:true,employee_account:true,leave_request:true,leave_decision:true,security_alert:true,system_updates:true})
  const [notificationPrefsBusy, setNotificationPrefsBusy] = useState(false)
  const [notificationPrefsNotice, setNotificationPrefsNotice] = useState('')
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>(typeof Notification !== 'undefined' ? Notification.permission : 'default')
  const [notificationDeviceCount, setNotificationDeviceCount] = useState(0)
  const [profile, setProfile] = useState({ age:'', date_of_birth:'', gender:'', marital_status:'', city:'', address:'', qualification:'', major:'', university:'', graduation_year:'', experience_years:'', previous_employer:'', skills:'', languages:'', expected_salary:'', availability_date:'', application_notes:'' })
  const [applicantFiles, setApplicantFiles] = useState<Record<string, File[]>>({})
  const [candidateUploadNotice, setCandidateUploadNotice] = useState('')
  const [selectedApplicantId, setSelectedApplicantId] = useState('')
  const [selectedAttemptId, setSelectedAttemptId] = useState('')
  const [reviewDrafts, setReviewDrafts] = useState<Record<string, { score: string; feedback: string }>>({})
  const [adminFileBusy, setAdminFileBusy] = useState(false)
  const [testLink, setTestLink] = useState('')
  const [candidateReview, setCandidateReview] = useState<any>(null)
  const [candidateReviewLoading, setCandidateReviewLoading] = useState(false)
  const [candidateReviewError, setCandidateReviewError] = useState('')
  const [shareNotice, setShareNotice] = useState('')
  const [feedbackRating, setFeedbackRating] = useState('5')
  const [feedbackDifficulty, setFeedbackDifficulty] = useState('')
  const [feedbackObstacles, setFeedbackObstacles] = useState('')
  const [feedbackFeatures, setFeedbackFeatures] = useState<string[]>([])
  const [feedbackSuggestions, setFeedbackSuggestions] = useState('')
  const [feedbackNotes, setFeedbackNotes] = useState('')
  const [retakeReason, setRetakeReason] = useState('')
  const [retakeRequested, setRetakeRequested] = useState(false)
  const [candidateEntryTab, setCandidateEntryTab] = useState<'register'|'retake'>('register')
  const [retakeFullName, setRetakeFullName] = useState('')
  const [retakeNationalId, setRetakeNationalId] = useState('')
  const [retakeNotice, setRetakeNotice] = useState('')
  const [retakeBusy, setRetakeBusy] = useState(false)
  const [retakeRows, setRetakeRows] = useState<any[]>([])
  const [exceptionApplicantId, setExceptionApplicantId] = useState('')
  const [exceptionReason, setExceptionReason] = useState('')
  const [exceptionExpiryHours, setExceptionExpiryHours] = useState('24')
  const [exceptionNotice, setExceptionNotice] = useState('')
  const [exceptionBusy, setExceptionBusy] = useState(false)
  const [exceptionRows, setExceptionRows] = useState<any[]>([])
  const [exceptionCreatedLink, setExceptionCreatedLink] = useState('')
  const [retakeLoading, setRetakeLoading] = useState(false)
  const [retakeStatus, setRetakeStatus] = useState<any>(null)
  const [retakeStatusLoading, setRetakeStatusLoading] = useState(false)
  const [feedbackNotice, setFeedbackNotice] = useState('')
  const [feedbackBusy, setFeedbackBusy] = useState(false)
  const [feedbackRows, setFeedbackRows] = useState<any[]>([])
  const [feedbackLoading, setFeedbackLoading] = useState(false)
  const [feedbackSearch, setFeedbackSearch] = useState('')
  const [feedbackFromDate, setFeedbackFromDate] = useState('')
  const [feedbackToDate, setFeedbackToDate] = useState('')
  const [position, setPosition] = useState('محاسب')
  const qualificationMajorOptions: Record<string, string[]> = {
    'الثانوية العامة': ['القسم العلمي','القسم الأدبي','القسم التجاري','القسم الصناعي','قسم آخر'],
    'دبلوم': ['محاسبة','إدارة أعمال','إدارة مكتبية','مختبرات','كيمياء','صناعات غذائية','كهرباء','ميكانيكا','تبريد وتكييف','تقنية معلومات','قانون','موارد بشرية','تخصص آخر'],
    'بكالوريوس': ['محاسبة','إدارة أعمال','إدارة عامة','اقتصاد','علوم مالية ومصرفية','قانون','موارد بشرية','كيمياء','كيمياء غذائية','علوم أغذية','هندسة غذائية','هندسة صناعية','هندسة كهربائية','هندسة ميكانيكية','ميكاترونكس','تحكم صناعي','سلامة وصحة مهنية','أمن صناعي','علوم حاسوب','تقنية معلومات','تخصص آخر'],
    'ماجستير': ['إدارة أعمال','إدارة عامة','محاسبة','تمويل','قانون','موارد بشرية','كيمياء','علوم أغذية','هندسة غذائية','هندسة صناعية','هندسة كهربائية','هندسة ميكانيكية','سلامة وصحة مهنية','أمن صناعي','تقنية معلومات','تخصص آخر'],
    'دكتوراه': ['إدارة أعمال','إدارة عامة','محاسبة','قانون','كيمياء','علوم أغذية','هندسة غذائية','هندسة صناعية','هندسة كهربائية','هندسة ميكانيكية','سلامة وصحة مهنية','أمن صناعي','تخصص آخر'],
    'أخرى': ['تخصص آخر']
  }
  const availableMajorOptions = qualificationMajorOptions[profile.qualification] || []
  const isFoodEngineeringTrack = /مهندس غذائي|مهندس تصنيع غذائي|كيميائي أغذية|كيميائي غذائي|أخصائي تصنيع غذائي|اخصائي تصنيع غذائي|هندسة غذائية|كيمياء غذائية|food engineer|food technologist|food chemist/i.test(position)
  const [current, setCurrent] = useState(0)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [testQuestions, setTestQuestions] = useState<ExamQuestion[]>([])
  const [testToken, setTestToken] = useState('')
  const [attemptId, setAttemptId] = useState('')
  const [finalObjectiveScore, setFinalObjectiveScore] = useState(0)
  const [finalObjectiveTotal, setFinalObjectiveTotal] = useState(100)
  const [finalResultGrade, setFinalResultGrade] = useState('')
  const [finalResultPending, setFinalResultPending] = useState(false)
  const [examError, setExamError] = useState('')
  const [secondsLeft, setSecondsLeft] = useState(3600)
  const [questionSecondsLeft, setQuestionSecondsLeft] = useState(60)
  const submitExamRef = useRef<() => Promise<void>>(async () => {})
  const ADMIN_LOGIN_EMAIL = 'adartalmwardalbshrytalwanalkna@gmail.com'
  const [adminUsername, setAdminUsername] = useState('alwan.admin')
  const [adminPassword, setAdminPassword] = useState('')
  const [adminAuthorized, setAdminAuthorized] = useState(false)
  const adminLastActivityRef = useRef(Date.now())
  const [adminError, setAdminError] = useState('')
  const [adminLoading, setAdminLoading] = useState(false)
  const [resetPassword, setResetPassword] = useState('')
  const [resetConfirm, setResetConfirm] = useState('')
  const [resetNotice, setResetNotice] = useState('')
  const [dashboardData, setDashboardData] = useState<any>(null)
  const [dashboardLoading, setDashboardLoading] = useState(false)
  const [liveNotice, setLiveNotice] = useState('')
  const seenAttemptIds = useRef<Set<string>>(new Set())
  const seenRetakeRequestIds = useRef<Set<string>>(new Set())
  const [dashboardError, setDashboardError] = useState('')
  const [questionBank, setQuestionBank] = useState<any[]>([])
  const [questionDrafts, setQuestionDrafts] = useState<Record<string,{answer:string;rubric:string}>>({})
  const [questionBankLoading, setQuestionBankLoading] = useState(false)
  const [questionBankError, setQuestionBankError] = useState('')
  const [previewModelId, setPreviewModelId] = useState('')
  const [previewQuestionIndex, setPreviewQuestionIndex] = useState(0)
  const [previewAnswers, setPreviewAnswers] = useState<Record<string,string>>({})
  const [previewShowAnswer, setPreviewShowAnswer] = useState(false)
  const [previewStarted, setPreviewStarted] = useState(false)
  const [previewComplete, setPreviewComplete] = useState(false)
  const [modelReviewScope, setModelReviewScope] = useState('model')
  const [modelReviewNote, setModelReviewNote] = useState('')
  const [modelSuggestedChange, setModelSuggestedChange] = useState('')
  const [modelReviewRating, setModelReviewRating] = useState('')
  const [modelReviewAction, setModelReviewAction] = useState('note')
  const [modelPauseDays, setModelPauseDays] = useState('7')
  const [modelReviewRows, setModelReviewRows] = useState<any[]>([])
  const [modelReviewBusy, setModelReviewBusy] = useState(false)
  const [modelReviewNotice, setModelReviewNotice] = useState('')
  const [adminSearch, setAdminSearch] = useState('')
  const deferredAdminSearch = useDeferredValue(adminSearch)
  const [adminApplicantsPage, setAdminApplicantsPage] = useState(1)
  const [showApplicantSearch, setShowApplicantSearch] = useState(false)
  const [adminStatusFilter, setAdminStatusFilter] = useState('all')
  const [adminView, setAdminView] = useState<'home'|'overview'|'ranking'|'employees'|'operations'|'contracts'|'cases'|'departments'|'feedback'|'audit'|'settings'|'control'|'reports'|'retakes'|'leaves'|'exceptions'|'employeeAccounts'|'approvals'|'examPreview'|'buildCenter'|'platformAccess'|'correspondence'>('home')
  const [approvalTab, setApprovalTab] = useState<'employeeAccounts'|'retakes'|'exceptions'>('employeeAccounts')
  const [adminViewHistory, setAdminViewHistory] = useState<typeof adminView[]>([])
  const navigateAdminView = (view: typeof adminView) => { if (view !== adminView) setAdminViewHistory(history => [...history, adminView]); setAdminView(view); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const goBackAdminView = () => { if (adminViewHistory.length) { setAdminView(adminViewHistory[adminViewHistory.length - 1]); setAdminViewHistory(history => history.slice(0, -1)) } else { setAdminView('home') } window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const goHomeAdminView = () => { if (adminView !== 'home') setAdminViewHistory(history => [...history, adminView]); setAdminView('home'); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const [reportsMode, setReportsMode] = useState<'analytics'|'conditional'|'individual'>('analytics')
  const [reportJobFilter, setReportJobFilter] = useState('all')
  const [reportStatusFilter, setReportStatusFilter] = useState('all')
  const [reportMinScore, setReportMinScore] = useState('')
  const [reportMaxScore, setReportMaxScore] = useState('')
  const [reportFromDate, setReportFromDate] = useState('')
  const [reportToDate, setReportToDate] = useState('')
  const [reportApplicantId, setReportApplicantId] = useState('')
  const [auditRows, setAuditRows] = useState<any[]>([])
  const [auditLoading, setAuditLoading] = useState(false)
  const [controlAdmins, setControlAdmins] = useState<any[]>([])
  const [controlAdminEmail, setControlAdminEmail] = useState('')
  const [controlBusy, setControlBusy] = useState(false)
  const [controlNotice, setControlNotice] = useState('')
  const [controlBackups, setControlBackups] = useState<any[]>([])
  const [controlHealth, setControlHealth] = useState<any>(null)
  const [controlHealthBusy, setControlHealthBusy] = useState(false)
  const [controlBackupBusy, setControlBackupBusy] = useState(false)
  const [weightedRanking, setWeightedRanking] = useState<any[]>([])
  const [rankingLoading, setRankingLoading] = useState(false)
  const [employeeRows, setEmployeeRows] = useState<any[]>([])
  const [employeeLoading, setEmployeeLoading] = useState(false)
  const [employeeError, setEmployeeError] = useState('')
  const [employeeForm, setEmployeeForm] = useState({employee_no:'',full_name:'',phone:'',job_title:'',department_name:'',hire_date:''})
  const [employeeSearch, setEmployeeSearch] = useState('')
  const [attendanceRows,setAttendanceRows]=useState<any[]>([])
  const [leaveRows,setLeaveRows]=useState<any[]>([])
  const [operationsLoading,setOperationsLoading]=useState(false)
  const [operationsError,setOperationsError]=useState('')
  const [attendanceForm,setAttendanceForm]=useState({employee_id:'',status:'present',notes:''})
  const [contractRows,setContractRows]=useState<any[]>([])
  const [caseRows,setCaseRows]=useState<any[]>([])
  const [departmentRows,setDepartmentRows]=useState<any[]>([])
  const [hrForm,setHrForm]=useState({employee_id:'',contract_type:'fixed_term',start_date:'',end_date:'',salary:'',case_type:'complaint',subject:'',details:'',department_name:'',department_code:'',manager_name:''})
  const [hrModuleError,setHrModuleError]=useState('')
  const [hrModuleBusy,setHrModuleBusy]=useState(false)
  const [rankingJobFilter, setRankingJobFilter] = useState('all')
  const [rankingMinimum, setRankingMinimum] = useState('0')
  const [evaluationApplicant, setEvaluationApplicant] = useState<any>(null)
  const [evaluationDraft, setEvaluationDraft] = useState({practical_score:'0',interview_score:'0',qualification_score:'0',notes:''})
  const [evaluationNotice, setEvaluationNotice] = useState('')
  const [evaluationBusy, setEvaluationBusy] = useState(false)
  const [compareApplicantIds, setCompareApplicantIds] = useState<string[]>([])
  const [selectedApplicantIds, setSelectedApplicantIds] = useState<string[]>([])
  const [bulkHiringStatus, setBulkHiringStatus] = useState('under_review')
  const [bulkActionBusy, setBulkActionBusy] = useState(false)
  const [installPrompt, setInstallPrompt] = useState<any>(null)
  const [appInstalled, setAppInstalled] = useState(false)
  const [employeeCode, setEmployeeCode] = useState('')
  const [employeeFullName, setEmployeeFullName] = useState('')
  const [employeeJobTitle, setEmployeeJobTitle] = useState('')
  const [employeeDepartment, setEmployeeDepartment] = useState('')
  const [employeeSection, setEmployeeSection] = useState('')
  const [employeeShift, setEmployeeShift] = useState('')
  const [employeeCategory, setEmployeeCategory] = useState('worker')
  const [employeeDirectManagerName, setEmployeeDirectManagerName] = useState('')
  const [employeeAccountManagers, setEmployeeAccountManagers] = useState<any[]>([])
  const [employeeAccountAccess, setEmployeeAccountAccess] = useState<Record<string,string>>({})
  const [employeeAccountManagerSelections, setEmployeeAccountManagerSelections] = useState<Record<string,string>>({})
  const [employeeRequestId, setEmployeeRequestId] = useState('')
  const [employeePassword, setEmployeePassword] = useState('')
  const [employeePasswordConfirm, setEmployeePasswordConfirm] = useState('')
  const [employeeNotice, setEmployeeNotice] = useState('')
  const [employeeNoticeType, setEmployeeNoticeType] = useState<'success'|'error'|'info'>('info')
  const [employeeBusy, setEmployeeBusy] = useState(false)
  const [employeeLoginCode, setEmployeeLoginCode] = useState('')
  const [employeeLoginPassword, setEmployeeLoginPassword] = useState('')
  const [employeeAccountRequests, setEmployeeAccountRequests] = useState<any[]>([])
  const [employeeAccountBusy, setEmployeeAccountBusy] = useState(false)
  const [employeeAccountNotice, setEmployeeAccountNotice] = useState('')
  const [activeEmployeeAccount, setActiveEmployeeAccount] = useState<any>(null)
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>(DEFAULT_PLATFORM_SETTINGS)
  const [platformSettingsSaved, setPlatformSettingsSaved] = useState<PlatformSettings>(DEFAULT_PLATFORM_SETTINGS)
  const [settingsSection, setSettingsSection] = useState<'identity'|'recruitment'|'exam'|'application'|'constants'>('identity')
  const [platformSettingsReady, setPlatformSettingsReady] = useState(false)
  const [platformSettingsBusy, setPlatformSettingsBusy] = useState(false)
  const [platformSettingsNotice, setPlatformSettingsNotice] = useState('')
  const [platformSettingsUpdatedAt, setPlatformSettingsUpdatedAt] = useState('')

  const startEmployeeRegistration = async (event: React.FormEvent) => {
    event.preventDefault(); if (!supabase || employeeBusy) return
    setEmployeeBusy(true); setEmployeeNotice('')
    const { data, error } = await supabase.functions.invoke('employee-account-onboarding', { body: { action: 'start', employee_code: employeeCode.trim(), full_name: employeeFullName.trim(), job_title: employeeJobTitle.trim(), department_label: employeeDepartment.trim(), section_name: employeeSection.trim(), shift_label: employeeShift.trim(), employee_category: employeeCategory, direct_manager_name: employeeDirectManagerName.trim() } })
    let serverMessage = data?.error || ''
    if (error && !serverMessage) {
      try {
        const response = (error as any).context
        if (response && typeof response.json === 'function') {
          const payload = await response.json()
          serverMessage = payload?.error || payload?.message || ''
        }
      } catch { /* Keep the safe fallback below when the response body is unavailable. */ }
    }
    setEmployeeBusy(false)
    if (error || data?.error) { setEmployeeNotice(serverMessage || 'تعذر تقديم طلب التسجيل. تحقق من الكود والاسم كما هما في كشف الموظفين، ثم أعد المحاولة.'); setEmployeeNoticeType('error'); return }
    setEmployeeRequestId(data.request_id)
    setEmployeeNotice('تم قبول الكود ضمن النطاقات الوظيفية المعتمدة. أكمل إنشاء كلمة المرور لإرسال طلبك إلى مدير المنصة للمراجعة اليدوية.'); setEmployeeNoticeType('success'); setScreen('employeeVerify')
  }
  const verifyEmployeeRegistration = async (event: React.FormEvent) => {
    event.preventDefault(); if (!supabase || employeeBusy) return
    if (employeePassword !== employeePasswordConfirm) { setEmployeeNotice('كلمتا المرور غير متطابقتين.'); setEmployeeNoticeType('error'); return }
    setEmployeeBusy(true); setEmployeeNotice('')
    const { data, error } = await supabase.functions.invoke('employee-account-onboarding', { body: { action: 'verify', request_id: employeeRequestId, employee_code: employeeCode.trim(), password: employeePassword, job_title: employeeJobTitle.trim(), department_label: employeeDepartment.trim(), section_name: employeeSection.trim(), shift_label: employeeShift.trim(), employee_category: employeeCategory, direct_manager_name: employeeDirectManagerName.trim() } })
    setEmployeeBusy(false)
    if (error || data?.error) { setEmployeeNotice(data?.error || 'تعذر إتمام التسجيل.'); setEmployeeNoticeType('error'); return }
    setEmployeePassword(''); setEmployeePasswordConfirm('')
    setEmployeeNotice(data?.message || 'تم إنشاء الحساب وإرسال طلب الاعتماد.'); setEmployeeNoticeType('success'); setScreen('portal')
  }
  const signInEmployee = async (event: React.FormEvent) => {
    event.preventDefault(); if (!supabase || employeeBusy) return
    const code = employeeLoginCode.trim(); if (!/^[0-9]{4,8}$/.test(code)) { setEmployeeNotice('أدخل الكود الوظيفي الصحيح.'); setEmployeeNoticeType('error'); return }
    setEmployeeBusy(true); setEmployeeNotice('')
    const { data, error } = await supabase.auth.signInWithPassword({ email: 'emp_' + code + '@employees.alwankanary.invalid', password: employeeLoginPassword })
    if (error || !data.session) { setEmployeeBusy(false); setEmployeeNotice('الكود الوظيفي أو كلمة المرور غير صحيحة.'); setEmployeeNoticeType('error'); return }
    const { data: access, error: accessError } = await supabase.functions.invoke('employee-account-onboarding', { body: { action: 'check_access' } })
    if (accessError || !access?.success) { await supabase.auth.signOut(); setEmployeeBusy(false); setEmployeeLoginPassword(''); setEmployeeNotice(access?.error || 'الحساب بانتظار اعتماد مدير المنصة.'); setEmployeeNoticeType('error'); return }
    setActiveEmployeeAccount(access); setEmployeeLoginPassword(''); setEmployeeBusy(false); setScreen('employeeHome')
  }
  const loadEmployeeAccountRequests = async () => {
    if (!supabase) return; setEmployeeAccountBusy(true); setEmployeeAccountNotice('')
    const { data, error } = await supabase.functions.invoke('employee-account-onboarding', { body: { action: 'admin_list' } })
    setEmployeeAccountBusy(false); if (error || data?.error) { setEmployeeAccountNotice(data?.error || 'تعذر تحميل الطلبات.'); return }
    setEmployeeAccountRequests(data?.requests || [])
    setEmployeeAccountManagers(data?.managers || [])
    setEmployeeAccountAccess(old => { const next = {...old}; (data?.requests || []).forEach((r:any) => { if (!next[r.id]) next[r.id] = 'leave_request' }); return next })
    setEmployeeAccountManagerSelections(old => { const next = {...old}; (data?.requests || []).forEach((r:any) => { if (r.direct_manager_user_id) next[r.id] = r.direct_manager_user_id }); return next })
  }
  const decideEmployeeAccount = async (id: string, decision: 'approve'|'reject') => {
    if (!supabase || employeeAccountBusy) return
    const reason = decision === 'reject' ? (window.prompt('اكتب سبب رفض طلب الحساب:') || '').trim() : ''
    if (decision === 'reject' && reason.length < 5) { setEmployeeAccountNotice('أدخل سبباً واضحاً للرفض.'); return }
    setEmployeeAccountBusy(true)
    const access_scope = employeeAccountAccess[id] || 'leave_request'
    const direct_manager_user_id = employeeAccountManagerSelections[id] || null
    const { data, error } = await supabase.functions.invoke('employee-account-onboarding', { body: { action: 'admin_decide', id, decision, reason, access_scope, direct_manager_user_id } })
    setEmployeeAccountBusy(false); if (error || data?.error) { setEmployeeAccountNotice(data?.error || 'تعذر حفظ القرار.'); return }
    setEmployeeAccountNotice(decision === 'approve' ? (access_scope === 'direct_manager' ? 'تم اعتماد الحساب وتفعيل صلاحية المسؤول المباشر.' : 'تم اعتماد الحساب بصلاحية طلب الإجازة فقط.') : 'تم رفض طلب الحساب.'); await loadEmployeeAccountRequests()
  }
  async function loadCandidateReview(token: string) {
    if (!supabase) { setCandidateReviewError('تعذر الاتصال بقاعدة البيانات.'); return }
    setCandidateReviewLoading(true)
    setCandidateReviewError('')
    const { data, error } = await supabase.rpc('get_candidate_exam_review', { p_token: token })
    setCandidateReviewLoading(false)
    if (error || !data) { setCandidateReviewError(error?.message || 'تعذر تحميل تقرير الإجابة.'); return }
    setCandidateReview(data)
    setScreen('candidateReview')
  }

  async function loadExamByToken(token: string) {
    if (!supabase) {
      setRegistrationNotice('تعذر الاتصال بقاعدة البيانات.')
      return
    }
    const { data, error } = await supabase.rpc('start_exam_by_test_token', { p_token: token })
    if (error || !data?.attempt_id || !Array.isArray(data.questions)) {
      setRegistrationNotice(error?.message || 'تعذر بدء الاختبار بهذا الرابط.')
      return
    }
    setTestToken(token)
    setAttemptId(data.attempt_id)
    setTestQuestions((data.questions as ExamQuestion[]).map((question) => normalizeExamQuestion(question, String(data.attempt_id))))
    const savedKey = `alwan-exam-progress:${token}`
    let saved: { attemptId?: string; current?: number; answers?: Record<string, string> } | null = null
    try { saved = JSON.parse(localStorage.getItem(savedKey) || 'null') } catch { saved = null }
    const canResume = saved?.attemptId === data.attempt_id
    setCurrent(canResume ? Math.min(Number(saved?.current || 0), Math.max(0, data.questions.length - 1)) : 0)
    setQuestionSecondsLeft((data.questions[canResume ? Math.min(Number(saved?.current || 0), Math.max(0, data.questions.length - 1)) : 0]?.type === 'essay') ? ESSAY_QUESTION_SECONDS : OBJECTIVE_QUESTION_SECONDS)
    setAnswers(canResume && saved?.answers ? saved.answers : {})
    const deadline = data.deadline_at ? new Date(data.deadline_at).getTime() : Date.now() + platformSettings.default_exam_duration_minutes * 60000
    setSecondsLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)))
    setScreen('exam')
  }

  useEffect(() => {
    const installed = window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true
    setAppInstalled(installed)
    const onInstallPrompt = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event)
    }
    const onInstalled = () => {
      setAppInstalled(true)
      setInstallPrompt(null)
    }
    window.addEventListener('beforeinstallprompt', onInstallPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onInstallPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  const enablePushNotifications = async () => {
    if (!supabase || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      setPushNotice('هذا المتصفح لا يدعم إشعارات الويب. افتح المنصة من Chrome على Android.')
      return
    }
    try {
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') { setNotificationPermission(permission); setPushNotice('لم يتم السماح بالإشعارات. فعّلها من إعدادات Chrome.'); return }
      setNotificationPermission(permission)
      const registration = await navigator.serviceWorker.register('/sw.js')
      const existing = await registration.pushManager.getSubscription()
      const subscription = existing || await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: Uint8Array.from(atob('BJfr+eWGMnygsiin1UC2SrUDDs9VFUdksSqJhAIpk/6aOyRkK2J/ZeVb6/1YjI70IoWE99vGMRIFbCAFTYC9d7w='), c => c.charCodeAt(0))
      })
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
      const user = sessionData.session?.user
      if (sessionError || !user || user.app_metadata?.role !== 'admin') {
        setPushNotice('يجب تسجيل الدخول بحساب مدير الموارد البشرية أولاً.')
        return
      }
      const json = subscription.toJSON()
      const { error } = await supabase.from('admin_push_subscriptions').upsert({
        user_id: user.id, endpoint: json.endpoint, p256dh: json.keys?.p256dh, auth: json.keys?.auth, updated_at: new Date().toISOString()
      }, { onConflict: 'endpoint' })
      if (error) throw error
      setPushNotice('تم ربط هذا الجوال بالإشعارات. سيصلك تنبيه عند تسجيل متقدم جديد.')
    } catch (error) {
      setPushNotice('تعذر تفعيل الإشعارات: ' + (error instanceof Error ? error.message : 'خطأ غير معروف'))
    }
  }

  const loadNotificationPreferences = async () => {
    if (!supabase) return
    setNotificationPrefsBusy(true)
    setNotificationPrefsNotice('')
    try {
      const { data: sessionData } = await supabase.auth.getSession()
      const user = sessionData.session?.user
      if (!user || user.app_metadata?.role !== 'admin') throw new Error('هذه الإعدادات متاحة لمدير المنصة فقط.')
      const [prefs, devices] = await Promise.all([
        supabase.from('admin_notification_preferences').select('*').eq('user_id', user.id).maybeSingle(),
        supabase.from('admin_push_subscriptions').select('id', { count:'exact', head:true }).eq('user_id', user.id)
      ])
      if (prefs.error) throw prefs.error
      if (devices.error) throw devices.error
      if (prefs.data) setNotificationPrefs({enabled:prefs.data.enabled,applicant_new:prefs.data.applicant_new,exam_retake:prefs.data.exam_retake,employee_account:prefs.data.employee_account,leave_request:prefs.data.leave_request,leave_decision:prefs.data.leave_decision,security_alert:prefs.data.security_alert,system_updates:prefs.data.system_updates})
      else {
        const defaults={enabled:true,applicant_new:true,exam_retake:true,employee_account:true,leave_request:true,leave_decision:true,security_alert:true,system_updates:true}
        setNotificationPrefs(defaults)
        const {error}=await supabase.from('admin_notification_preferences').upsert({user_id:user.id,...defaults},{onConflict:'user_id'})
        if(error) throw error
      }
      setNotificationDeviceCount(devices.count||0)
      setNotificationPermission(typeof Notification !== 'undefined' ? Notification.permission : 'default')
    } catch(error) {
      setNotificationPrefsNotice('تعذر تحميل إعدادات الإشعارات: '+(error instanceof Error?error.message:'خطأ غير معروف'))
    } finally { setNotificationPrefsBusy(false) }
  }

  const saveNotificationPreference = async (key: keyof typeof notificationPrefs, value: boolean) => {
    if (!supabase || notificationPrefsBusy) return
    const next={...notificationPrefs,[key]:value}
    setNotificationPrefs(next)
    setNotificationPrefsBusy(true)
    setNotificationPrefsNotice('')
    try {
      const {data:{session}}=await supabase.auth.getSession()
      const user=session?.user
      if(!user || user.app_metadata?.role!=='admin') throw new Error('انتهت جلسة مدير المنصة.')
      const {error}=await supabase.from('admin_notification_preferences').upsert({user_id:user.id,...next,updated_at:new Date().toISOString()},{onConflict:'user_id'})
      if(error) throw error
      setNotificationPrefsNotice('تم حفظ إعدادات الإشعارات.')
    } catch(error) {
      setNotificationPrefs(old=>({...old,[key]:!value}))
      setNotificationPrefsNotice('لم يتم حفظ التغيير: '+(error instanceof Error?error.message:'خطأ غير معروف'))
    } finally {setNotificationPrefsBusy(false)}
  }

  const sendNotificationTest = async () => {
    if(!supabase) return
    setNotificationPrefsBusy(true)
    setNotificationPrefsNotice('')
    try {
      const {error}=await supabase.functions.invoke('send-applicant-push',{body:{test:true,title:'اختبار إشعارات منصة ألوان الكناري',body:'تم تفعيل قناة الإشعارات الخارجية لهذا الجهاز بنجاح.',url:'/admin',tag:'admin-notification-test'}})
      if(error) throw error
      setNotificationPrefsNotice('تم إرسال طلب الإشعار التجريبي. تحقق من إشعارات الجهاز.')
    } catch(error) {
      setNotificationPrefsNotice('تعذر إرسال الاختبار: '+(error instanceof Error?error.message:'خطأ غير معروف'))
    } finally {setNotificationPrefsBusy(false)}
  }

  const installApp = async () => {
    if (!installPrompt) {
      setRegistrationNotice('لتثبيت التطبيق: افتح قائمة المتصفح ثم اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».')
      return
    }
    await installPrompt.prompt()
    await installPrompt.userChoice
    setInstallPrompt(null)
  }

  const loadPlatformSettings = async () => {
    if (!supabase) {
      setPlatformSettingsReady(true)
      return
    }
    const { data, error } = await supabase.from('platform_admin_settings').select('settings,updated_at').eq('id','global').maybeSingle()
    if (!error && data?.settings) {
      const loadedSettings = { ...DEFAULT_PLATFORM_SETTINGS, ...data.settings }
      setPlatformSettings(loadedSettings)
      setPlatformSettingsSaved(loadedSettings)
      setPlatformSettingsUpdatedAt(data.updated_at || '')
    } else if (error) {
      console.error('تعذر تحميل إعدادات المنصة:', error.message)
      setPlatformSettingsNotice('تعذر تحميل الإعدادات من قاعدة البيانات: ' + error.message)
    } else {
      setPlatformSettingsSaved(DEFAULT_PLATFORM_SETTINGS)
    }
    setPlatformSettingsReady(true)
  }

  const loadAdminCenter = async () => {
    if (!supabase) return
    setControlBusy(true)
    setControlNotice('')
    try {
      const [admins, backups, health] = await Promise.all([
        supabase.rpc('list_platform_admins'),
        supabase.from('platform_backup_snapshots').select('id,backup_name,created_at,created_by').order('created_at',{ascending:false}).limit(30),
        supabase.rpc('get_platform_health')
      ])
      if (admins.error) throw admins.error
      if (backups.error) throw backups.error
      if (health.error) throw health.error
      setControlAdmins(Array.isArray(admins.data)?admins.data:[])
      setControlBackups(backups.data||[])
      setControlHealth(health.data||null)
    } catch (error) {
      setControlNotice('تعذر تحميل مركز الإدارة: '+(error instanceof Error?error.message:'تحقق من اتصال المنصة وصلاحيات المدير.'))
    } finally { setControlBusy(false); setControlHealthBusy(false) }
  }

  const loadExamExceptions = async () => {
    if (!supabase) return
    setExceptionBusy(true)
    setExceptionNotice('')
    const { data, error } = await supabase.rpc('list_admin_exam_exceptions')
    if (error) setExceptionNotice('تعذر تحميل سجل الاستثناءات: ' + error.message)
    else setExceptionRows(Array.isArray(data) ? data : [])
    setExceptionBusy(false)
  }

  const createExamException = async () => {
    if (!supabase || exceptionBusy) return
    if (!exceptionApplicantId) { setExceptionNotice('حدد المتقدم أولاً.'); return }
    if (exceptionReason.trim().length < 20) { setExceptionNotice('اكتب مبرراً تفصيلياً لا يقل عن 20 حرفاً.'); return }
    if (!window.confirm('سيتم إصدار رابط اختبار استثنائي خاص بهذا المتقدم وتسجيل المبرر باسم مدير المنصة. هل تريد المتابعة؟')) return
    setExceptionBusy(true)
    setExceptionNotice('')
    setExceptionCreatedLink('')
    const { data, error } = await supabase.rpc('create_admin_exam_exception', {
      p_applicant_id: exceptionApplicantId,
      p_reason: exceptionReason.trim(),
      p_expiry_hours: Number(exceptionExpiryHours),
    })
    if (error || !data?.access_token) {
      setExceptionNotice('تعذر إصدار الاستثناء: ' + (error?.message || 'لم يرجع النظام رابطاً صالحاً.'))
    } else {
      const url = window.location.origin + '/?token=' + data.access_token
      setExceptionCreatedLink(url)
      setExceptionNotice('تم إصدار رابط الاستثناء للمتقدم ' + (data.applicant_name || '') + '، وتنتهي صلاحيته في ' + new Date(data.expires_at).toLocaleString('ar') + '.')
      setExceptionReason('')
      await loadExamExceptions()
    }
    setExceptionBusy(false)
  }

  const revokeExamException = async (exceptionId: string) => {
    if (!supabase || exceptionBusy) return
    if (!window.confirm('هل تريد سحب رابط الاستثناء؟ لن يستطيع المتقدم بدء الاختبار بهذا الرابط بعد السحب.')) return
    setExceptionBusy(true)
    const { data, error } = await supabase.rpc('revoke_admin_exam_exception', { p_exception_id: exceptionId })
    setExceptionNotice(error ? 'تعذر سحب الرابط: ' + error.message : (data?.message || 'تم سحب الرابط.'))
    await loadExamExceptions()
    setExceptionBusy(false)
  }

  const refreshAdminCenterHealth = async () => {
    if (!supabase) return
    setControlHealthBusy(true)
    const {data,error}=await supabase.rpc('get_platform_health')
    if(error) setControlNotice('تعذر فحص سلامة قاعدة البيانات: '+error.message)
    else {setControlHealth(data);setControlNotice('اكتمل فحص اتصال قاعدة البيانات والجداول الرئيسية.')}
    setControlHealthBusy(false)
  }

  const changePlatformAdminAccess = async (grantAccess:boolean) => {
    if (!supabase || !controlAdminEmail.trim() || controlBusy) return
    const email=controlAdminEmail.trim()
    if (!window.confirm(grantAccess
      ? 'هل تريد منح صلاحية مدير المنصة لهذا البريد؟ سيتمكن من الوصول إلى بيانات المتقدمين والموظفين.'
      : 'هل تريد سحب صلاحية مدير المنصة من هذا البريد؟')) return
    setControlBusy(true);setControlNotice('')
    try {
      const {error}=await supabase.rpc('set_platform_admin_access',{target_email:email,grant_access:grantAccess})
      if(error) throw error
      setControlNotice(grantAccess?'تم منح صلاحية مدير المنصة للحساب. يجب على المستخدم تسجيل الخروج والدخول مجدداً.':'تم سحب صلاحية المدير. يجب على المستخدم تسجيل الخروج والدخول مجدداً.')
      setControlAdminEmail('')
      await loadAdminCenter()
    } catch(error) {
      setControlNotice('تعذر تعديل الصلاحية: '+(error instanceof Error?error.message:'خطأ غير معروف'))
      setControlBusy(false)
    }
  }

  const downloadPlatformBackup = async (backupId:string, backupName:string) => {
    if (!supabase) return
    setControlBackupBusy(true);setControlNotice('')
    try {
      const {data,error}=await supabase.rpc('get_platform_backup',{backup_uuid:backupId})
      if(error) throw error
      const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json;charset=utf-8'})
      const url=URL.createObjectURL(blob)
      const link=document.createElement('a')
      link.href=url;link.download=(backupName||'alwan-kanary-backup').replace(/[^\p{L}\p{N}\-_ ]/gu,'_')+'.json'
      document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(url)
      setControlNotice('تم تجهيز ملف النسخة الاحتياطية للتنزيل. احتفظ به في مكان آمن.')
    } catch(error) {
      setControlNotice('تعذر تنزيل النسخة: '+(error instanceof Error?error.message:'خطأ غير معروف'))
    } finally {setControlBackupBusy(false)}
  }

  const createPlatformBackup = async () => {
    if (!supabase || controlBackupBusy) return
    if (!window.confirm('سيتم إنشاء نسخة من بيانات المتقدمين والاختبارات والموارد البشرية والإعدادات وسجل التدقيق. تحتوي النسخة على بيانات شخصية وسرية. هل تريد المتابعة؟')) return
    setControlBackupBusy(true);setControlNotice('')
    try {
      const {data,error}=await supabase.rpc('create_platform_backup')
      if(error) throw error
      const row=Array.isArray(data)?data[0]:data
      if(!row?.backup_id) throw new Error('لم يرجع النظام معرّف النسخة الاحتياطية')
      const {data:backupData,error:downloadError}=await supabase.rpc('get_platform_backup',{backup_uuid:row.backup_id})
      if(downloadError) throw downloadError
      const blob=new Blob([JSON.stringify(backupData,null,2)],{type:'application/json;charset=utf-8'})
      const url=URL.createObjectURL(blob)
      const link=document.createElement('a')
      link.href=url;link.download='alwan-kanary-backup-'+new Date().toISOString().slice(0,10)+'.json'
      document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(url)
      setControlNotice('تم إنشاء النسخة الاحتياطية وحفظها في قاعدة البيانات وتنزيل ملف JSON إلى جهازك.')
      await loadAdminCenter()
    } catch(error) {
      setControlNotice('تعذر إنشاء النسخة الاحتياطية: '+(error instanceof Error?error.message:'خطأ غير معروف'))
    } finally {setControlBackupBusy(false)}
  }

  const savePlatformSettings = async () => {
    if (!supabase || platformSettingsBusy) return
    setPlatformSettingsBusy(true)
    setPlatformSettingsNotice('')
    try {
      const { data: userData, error: userError } = await supabase.auth.getUser()
      if (userError || !userData.user || userData.user.app_metadata?.role !== 'admin') {
        setPlatformSettingsNotice('انتهت جلسة المدير أو لا تملك صلاحية تعديل الإعدادات. سجّل الدخول مجدداً.')
        return
      }
      const { data, error } = await supabase.from('platform_admin_settings').upsert({
        id: 'global',
        settings: platformSettings,
        updated_by: userData.user.id,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'id' }).select('updated_at').single()
      if (error) throw error
      setPlatformSettingsUpdatedAt(data.updated_at || new Date().toISOString())
      setPlatformSettingsSaved({ ...platformSettings })
      setPlatformSettingsNotice('تم حفظ التغييرات وتطبيقها بنجاح على واجهة المتقدمين.')
      await supabase.from('hr_audit_log').insert({
        actor_id: userData.user.id,
        action: 'PLATFORM_SETTINGS_UPDATE',
        entity_type: 'platform_admin_settings',
        entity_id: 'global',
        details: {
          registration_open: platformSettings.registration_open,
          maintenance_mode: platformSettings.maintenance_mode,
          notifications_enabled: platformSettings.notifications_enabled,
          allow_pwa_install: platformSettings.allow_pwa_install,
        },
      })
    } catch (error) {
      setPlatformSettingsNotice('تعذر حفظ الإعدادات: ' + (error instanceof Error ? error.message : 'خطأ غير معروف'))
    } finally {
      setPlatformSettingsBusy(false)
    }
  }

  // إنهاء جلسة الإدارة تلقائياً بعد عشر دقائق من عدم النشاط.
  useEffect(() => {
    if (screen !== 'dashboard' || !adminAuthorized || !supabase) return
    const client = supabase
    let endingSession = false
    adminLastActivityRef.current = Date.now()
    const recordActivity = () => { adminLastActivityRef.current = Date.now() }
    const activityEvents: Array<keyof WindowEventMap> = ['pointerdown', 'pointermove', 'keydown', 'touchstart', 'scroll', 'wheel', 'click']
    activityEvents.forEach((eventName) => window.addEventListener(eventName, recordActivity, { passive: true }))
    const inactivityTimer = window.setInterval(async () => {
      if (endingSession || Date.now() - adminLastActivityRef.current < 3 * 60 * 1000) return
      endingSession = true
      window.clearInterval(inactivityTimer)
      const { error } = await client.auth.signOut({ scope: 'local' })
      if (error) console.error('تعذر إنهاء جلسة الإدارة بعد الخمول:', error)
      setAdminAuthorized(false)
      window.alert('انتهت مدة الخمول، حرصاً على حماية بيانات المنصة تم تسجيل خروجك تلقائياً.')
      window.location.replace('/')
    }, 1000)
    return () => {
      window.clearInterval(inactivityTimer)
      activityEvents.forEach((eventName) => window.removeEventListener(eventName, recordActivity))
    }
  }, [screen, adminAuthorized])

  useEffect(() => {
    void loadPlatformSettings()
  }, [])

  useEffect(() => {
    if (!supabase || !adminAuthorized || screen !== 'dashboard') return
    const client = supabase
    let active = true
    let initialized = false
    const checkRetakeRequests = async () => {
      const { data, error } = await client.rpc('get_admin_exam_retake_requests')
      if (!active || error || !Array.isArray(data)) return
      const pending = data.filter((item: any) => item.status === 'pending')
      if (!initialized) {
        pending.forEach((item: any) => seenRetakeRequestIds.current.add(String(item.id)))
        initialized = true
      } else {
        const fresh = pending.filter((item: any) => !seenRetakeRequestIds.current.has(String(item.id)))
        fresh.forEach((item: any) => seenRetakeRequestIds.current.add(String(item.id)))
        if (fresh.length) {
          const first = fresh[0]
          const message = fresh.length === 1
            ? `تنبيه مدير المنصة: ${first.full_name || 'متقدم'} يطلب إعادة الاختبار.`
            : `تنبيه مدير المنصة: وصل ${fresh.length} طلبات إعادة اختبار جديدة، منها طلب ${first.full_name || 'متقدم'}.`
          setLiveNotice(message)
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            new Notification('طلب إعادة اختبار جديد', { body: message, icon: '/icons/icon-192.png', tag: 'candidate-retake-' + String(first.id) })
          }
        }
      }
      if (adminView === 'retakes') setRetakeRows(data)
    }
    void checkRetakeRequests()
    const timer = window.setInterval(() => { void checkRetakeRequests() }, 15000)
    return () => { active = false; window.clearInterval(timer) }
  }, [adminAuthorized, screen, adminView])

  useEffect(() => {
    if (!supabase || !testToken || (screen !== 'result' && screen !== 'candidateReview')) { setRetakeStatus(null); return }
    const client = supabase
    let active = true
    const refreshRetakeStatus = async () => {
      const { data, error } = await client.rpc('get_candidate_exam_retake_status', { p_token: testToken })
      if (active && !error) setRetakeStatus(data || null)
    }
    setRetakeStatusLoading(true)
    void refreshRetakeStatus().finally(() => { if (active) setRetakeStatusLoading(false) })
    const refreshInterval = window.setInterval(() => { void refreshRetakeStatus() }, 15000)
    return () => { active = false; window.clearInterval(refreshInterval) }
  }, [testToken, screen])

  useEffect(() => {
    if (!supabase) return
    const params = new URLSearchParams(window.location.search)
    const reviewToken = params.get('review')
    supabase.auth.getSession().then(({ data }) => {
      const isAdmin = data.session?.user.app_metadata?.role === 'admin'
      setAdminAuthorized(isAdmin)
      const wantsAdmin = window.location.pathname === '/admin' || window.location.pathname.startsWith('/admin/')
      const wantsAuditor = window.location.pathname === '/auditor' || window.location.pathname.startsWith('/auditor/')
      if (wantsAuditor) setScreen('auditor')
      else if (reviewToken) { setTestToken(reviewToken); setScreen('candidateReview') }
      else if (wantsAdmin && isAdmin) { const requestedView = params.get('view') as typeof adminView; const allowedViews: typeof adminView[] = ['home','approvals','overview','ranking','employees','operations','contracts','cases','departments','feedback','audit','settings','control','reports','retakes','leaves','exceptions','employeeAccounts','platformAccess','correspondence']; const requestedTab = params.get('tab'); setAdminView(allowedViews.includes(requestedView) ? requestedView : 'home'); if (requestedView === 'approvals') setApprovalTab(requestedTab === 'retakes' || requestedTab === 'exceptions' ? requestedTab : 'employeeAccounts'); setScreen('dashboard') }
      else if (wantsAdmin) setScreen('login')
      else if (window.location.pathname === '/portal') setScreen('portal')
      else if (window.location.pathname === '/apply') setScreen('register')
      else setScreen('home')
    })
    if (reviewToken) void loadCandidateReview(reviewToken)
    const token = params.get('token')
    if (token) {
      supabase.rpc('get_applicant_by_test_token', { p_token: token }).then(({ data, error }) => {
        if (!error && data) {
          setName(data.full_name || '')
          setPosition(data.job_title || 'محاسب')
          setEmail(data.email || '')
          void loadExamByToken(token)
        } else {
          setRegistrationNotice('رابط الاختبار غير صالح أو انتهت صلاحيته.')
        }
      })
    }
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') setScreen('reset')
      const isAdmin = session?.user.app_metadata?.role === 'admin'
      setAdminAuthorized(isAdmin)
      if (!session) setScreen((current) => current === 'dashboard' ? 'portal' : current)
    })
    return () => listener.subscription.unsubscribe()
  }, [])


  const submitPortalRetakeRequest = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!supabase) { setRetakeNotice('تعذر الاتصال بقاعدة البيانات. حاول لاحقاً.'); return }
    const fullName = retakeFullName.trim().replace(/\s+/g, ' ')
    const nationalIdValue = retakeNationalId.replace(/\D/g, '')
    if (fullName.split(' ').length < 4) { setRetakeNotice('أدخل الاسم الرباعي كاملاً كما هو في البطاقة الشخصية.'); return }
    if (nationalIdValue.length !== 11) { setRetakeNotice('أدخل الرقم الوطني الصحيح المكون من 11 رقماً.'); return }
    if (retakeReason.trim().length < 10) { setRetakeNotice('اكتب سبباً واضحاً لا يقل عن 10 أحرف.'); return }
    setRetakeBusy(true); setRetakeNotice('')
    const { data, error } = await supabase.rpc('request_candidate_exam_retake_by_identity', {
      p_full_name: fullName, p_national_id: nationalIdValue, p_reason: retakeReason.trim()
    })
    setRetakeBusy(false)
    if (error) setRetakeNotice(error.message || 'تعذر إرسال الطلب.')
    else { setRetakeNotice(data?.message || 'تم التحقق من بياناتك وإرسال طلب إعادة الاختبار إلى إدارة المنصة للمراجعة والاعتماد.'); setRetakeFullName(''); setRetakeNationalId(''); setRetakeReason('') }
  }

  const requestPasswordReset = async () => {
    if (!supabase) {
      setAdminError('الاتصال بقاعدة البيانات غير مكتمل. يرجى مراجعة إعدادات Supabase.')
      return
    }
    if (!ADMIN_LOGIN_EMAIL) {
      setAdminError('بيانات استعادة حساب المدير غير مكتملة.')
      return
    }
    setAdminLoading(true)
    setAdminError('')
    setResetNotice('')
    const { error } = await supabase.auth.resetPasswordForEmail(ADMIN_LOGIN_EMAIL, {
      redirectTo: `${window.location.origin}/admin`,
    })
    setAdminLoading(false)
    if (error) setAdminError('تعذر إرسال رابط الاستعادة. تحقق من إعدادات البريد في Supabase ثم حاول مجدداً.')
    else setResetNotice('إذا كان البريد مسجلاً، فسيصلك رابط إعادة تعيين كلمة المرور. تحقق من الوارد والرسائل غير المرغوب فيها.')
  }

  const saveNewPassword = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!supabase) return
    if (resetPassword.length < 8) {
      setAdminError('يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.')
      return
    }
    if (resetPassword !== resetConfirm) {
      setAdminError('كلمتا المرور غير متطابقتين.')
      return
    }
    setAdminLoading(true)
    setAdminError('')
    const { error } = await supabase.auth.updateUser({ password: resetPassword })
    setAdminLoading(false)
    if (error) setAdminError('تعذر تحديث كلمة المرور. افتح رابط الاستعادة الأحدث من بريدك وحاول مجدداً.')
    else {
      setResetNotice('تم تحديث كلمة المرور بنجاح. يمكنك الآن تسجيل الدخول.')
      setAdminPassword('')
      setResetPassword('')
      setResetConfirm('')
      setScreen('login')
    }
  }

  const signInAdmin = async () => {
    if (adminLoading) return
    if (!supabase) {
      setAdminError('الاتصال بقاعدة البيانات غير مكتمل. يرجى مراجعة إعدادات Supabase.')
      return
    }
    setAdminLoading(true)
    setAdminError('جارٍ الاتصال والتحقق من بيانات المدير...')
    try {
      if (adminUsername.trim().toLowerCase() !== 'alwan.admin') {
        setAdminAuthorized(false)
        setAdminError('اسم المستخدم أو كلمة المرور غير صحيحة.')
        return
      }
      const { data, error } = await supabase.auth.signInWithPassword({
        email: ADMIN_LOGIN_EMAIL,
        password: adminPassword,
      })
      if (error || data.user?.app_metadata?.role !== 'admin') {
        if (data.session) await supabase.auth.signOut()
        setAdminAuthorized(false)
        setAdminError(error ? 'فشل تسجيل الدخول: تحقق من البريد وكلمة المرور واتصال الإنترنت.' : 'الحساب لا يحمل صلاحية مدير المنصة.')
        return
      }
      setAdminAuthorized(true)
      setAdminPassword('')
      setAdminError('')
      const requestedView = new URLSearchParams(window.location.search).get('view') as typeof adminView; const allowedViews: typeof adminView[] = ['home','overview','ranking','employees','operations','contracts','cases','departments','feedback','audit','settings','control','reports','retakes','exceptions','employeeAccounts','examPreview','buildCenter','platformAccess','correspondence']; setAdminView(allowedViews.includes(requestedView) ? requestedView : 'home')
      setScreen('dashboard')
    } catch {
      setAdminError('تعذر الاتصال بالخادم. تحقق من الإنترنت ثم أعد المحاولة.')
    } finally {
      setAdminLoading(false)
    }
  }

  useEffect(() => {
    if (screen !== 'dashboard' || !adminAuthorized || !supabase) return
    let cancelled = false
    let firstLoad = true
    const refreshDashboard = async () => {
      const { data, error } = await supabase!.rpc('get_admin_dashboard_data')
      if (cancelled) return
      if (error) {
        setDashboardError('تعذر تحميل بيانات لوحة المدير: ' + error.message)
        setDashboardLoading(false)
        return
      }
      const people = Array.isArray(data?.applicants) ? data.applicants : []
      const attempts = people.flatMap((person: any) => (person.attempts || [])
        .filter((attempt: any) => attempt.submitted_at)
        .map((attempt: any) => ({ ...attempt, applicant_name: person.full_name, applicant_id: person.id, job_title: person.job_title })))
      const currentIds = new Set<string>(attempts.map((attempt: any) => attempt.id))
      if (!firstLoad) {
        const fresh = attempts.find((attempt: any) => !seenAttemptIds.current.has(attempt.id))
        if (fresh) setLiveNotice('تم استلام اختبار جديد من ' + fresh.applicant_name + ' — النتيجة محفوظة داخل ملفه.')
      }
      seenAttemptIds.current = currentIds
      firstLoad = false
      setDashboardData(data)
      setDashboardError('')
      setDashboardLoading(false)
    }
    setDashboardLoading(true)
    void refreshDashboard()
    // Realtime changes are coalesced to avoid repeated dashboard RPCs during a burst of writes.
    let refreshDebounce: number | undefined
    const scheduleDashboardRefresh = () => {
      if (refreshDebounce !== undefined) window.clearTimeout(refreshDebounce)
      refreshDebounce = window.setTimeout(() => { void refreshDashboard() }, 250)
    }
    // Realtime is the fast path; a slower poll is retained as a recovery fallback.
    const refreshTimer = window.setInterval(() => { void refreshDashboard() }, 30000)
    const channel = supabase.channel('hr-admin-live-updates')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'test_attempts' }, scheduleDashboardRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'applicants' }, scheduleDashboardRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'applicant_documents' }, scheduleDashboardRefresh)
      .subscribe()
    return () => {
      cancelled = true
      window.clearInterval(refreshTimer)
      if (refreshDebounce !== undefined) window.clearTimeout(refreshDebounce)
      void supabase!.removeChannel(channel)
    }
  }, [screen, adminAuthorized])

  useEffect(() => {
    if (screen !== 'dashboard' || !adminAuthorized || adminView !== 'control') return
    void loadAdminCenter()
  }, [screen, adminAuthorized, adminView])

  useEffect(() => {
    if (screen !== 'dashboard' || !adminAuthorized || adminView !== 'settings') return
    void loadPlatformSettings()
  }, [screen, adminAuthorized, adminView])

  useEffect(() => {
    if (screen !== 'dashboard' || !adminAuthorized || !supabase) return
    let cancelled = false
    setQuestionBankLoading(true)
    supabase.rpc('get_admin_question_bank').then(({data,error}) => {
      if (cancelled) return
      if (error) setQuestionBankError('تعذر تحميل نماذج الإجابة: '+error.message)
      else setQuestionBank(data || [])
      setQuestionBankLoading(false)
    })
    return () => { cancelled = true }
  }, [screen,adminAuthorized])

  useEffect(() => {
    if (screen !== 'dashboard' || !adminAuthorized || adminView !== 'examPreview' || !previewModelId || !supabase) return
    let cancelled = false
    supabase.from('admin_exam_model_reviews').select('id,created_at,review_scope,rating,note,suggested_change,action_taken,pause_until,status,question_id').eq('test_id',previewModelId).order('created_at',{ascending:false}).limit(100).then(({data,error})=>{
      if (cancelled) return
      if (error) setModelReviewNotice('تعذر تحميل سجل الملاحظات: '+error.message)
      else setModelReviewRows(data||[])
    })
    return ()=>{cancelled=true}
  },[screen,adminAuthorized,adminView,previewModelId])

  useEffect(() => {
    if (screen !== 'exam') return
    const timer = window.setInterval(() => {
      setSecondsLeft((value) => {
        if (value <= 1) {
          window.clearInterval(timer)
          void submitExam()
          return 0
        }
        return value - 1
      })
    }, 1000)
    return () => window.clearInterval(timer)
  }, [screen])

  useEffect(() => {
    if (screen !== 'exam' || !testQuestions.length) return
    setQuestionSecondsLeft(testQuestions[current]?.type === 'essay' ? ESSAY_QUESTION_SECONDS : OBJECTIVE_QUESTION_SECONDS)
    const questionTimer = window.setInterval(() => {
      setQuestionSecondsLeft((remaining) => {
        if (remaining <= 1) {
          window.clearInterval(questionTimer)
          if (current >= testQuestions.length - 1) void submitExamRef.current()
          else setCurrent((index) => index + 1)
          return 0
        }
        return remaining - 1
      })
    }, 1000)
    return () => window.clearInterval(questionTimer)
  }, [screen, current, testQuestions.length])

  useEffect(() => {
    if (screen !== 'exam' || !testToken || !attemptId) return
    try { localStorage.setItem(`alwan-exam-progress:${testToken}`, JSON.stringify({ attemptId, current, answers })) } catch { /* تظل الإجابات الحالية محفوظة في الذاكرة */ }
  }, [screen, testToken, attemptId, current, answers])

  useEffect(() => {
    if (screen !== 'exam' || !testToken || !attemptId || !supabase) return
    let cancelled = false
    let exitHandled = false
    const cancelForLeaving = () => {
      if (exitHandled || cancelled) return
      exitHandled = true
      void supabase!.rpc('cancel_exam_on_exit', { p_token: testToken, p_attempt_id: attemptId })
      try { localStorage.removeItem(`alwan-exam-progress:${testToken}`) } catch { /* تجاهل */ }
      window.history.replaceState({}, '', '/')
      setTestToken(''); setAttemptId(''); setAnswers({}); setTestQuestions([]); setScreen('register')
      setRegistrationNotice('تم إلغاء محاولة الاختبار بسبب مغادرة الصفحة. يلزم تقديم طلب تسجيل جديد.')
    }
    const onVisibility = () => { if (document.visibilityState === 'hidden') cancelForLeaving() }
    const onPageHide = () => cancelForLeaving()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'PrintScreen') { event.preventDefault(); setExamError('التصوير غير مسموح أثناء الاختبار.'); try { void navigator.clipboard.writeText('') } catch { /* لا يدعم المتصفح ذلك */ } }
      if ((event.ctrlKey || event.metaKey) && ['c','x','v','p','s'].includes(event.key.toLowerCase())) event.preventDefault()
    }
    const onCopy = (event: ClipboardEvent) => event.preventDefault()
    const onPaste = (event: ClipboardEvent) => { event.preventDefault(); setExamError('اللصق غير مسموح. اكتب إجابتك بنفسك.') }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', onPageHide)
    document.addEventListener('keydown', onKeyDown, true)
    document.addEventListener('copy', onCopy, true)
    document.addEventListener('cut', onCopy, true)
    document.addEventListener('paste', onPaste, true)
    return () => { cancelled = true; document.removeEventListener('visibilitychange', onVisibility); window.removeEventListener('pagehide', onPageHide); document.removeEventListener('keydown', onKeyDown, true); document.removeEventListener('copy', onCopy, true); document.removeEventListener('cut', onCopy, true); document.removeEventListener('paste', onPaste, true) }
  }, [screen, testToken, attemptId])

  const objectiveScore = finalObjectiveScore
  const answeredCount = Object.keys(answers).length
  const progress = testQuestions.length ? (answeredCount / testQuestions.length) * 100 : 0
  const minutes = Math.floor(secondsLeft / 60)
  const seconds = secondsLeft % 60

  const adminApplicants = dashboardData?.applicants || []
  const selectedPreviewModel = questionBank.find((model:any) => model.test_id === previewModelId) || null
  const selectedPreviewQuestions = Array.isArray(selectedPreviewModel?.questions) ? selectedPreviewModel.questions : []
  const selectedPreviewQuestion = selectedPreviewQuestions[previewQuestionIndex] || null
  const filteredAdminApplicants = useMemo(() => {
    const query=deferredAdminSearch.trim().toLocaleLowerCase('ar')
    return adminApplicants.filter((person:any) => {
      const matchesQuery=!query || [person.full_name,person.id,person.national_id,person.phone,person.email,person.job_title,person.city].some((value:any)=>String(value||'').toLocaleLowerCase('ar').includes(query))
      const status=person.attempt_status||'not_started'
      const matchesStatus=adminStatusFilter==='all' || (adminStatusFilter==='not_started' ? !person.attempt_id : adminStatusFilter.startsWith('hiring:') ? person.hiring_status===adminStatusFilter.slice(7) : status===adminStatusFilter)
      return matchesQuery && matchesStatus
    })
  }, [adminApplicants, deferredAdminSearch, adminStatusFilter])
  const adminApplicantPageSize = 25
  const adminApplicantPageCount = Math.max(1, Math.ceil(filteredAdminApplicants.length / adminApplicantPageSize))
  const pagedAdminApplicants = filteredAdminApplicants.slice((adminApplicantsPage - 1) * adminApplicantPageSize, adminApplicantsPage * adminApplicantPageSize)
  useEffect(() => { setAdminApplicantsPage(1) }, [deferredAdminSearch, adminStatusFilter])
  useEffect(() => {
    if (screen !== 'dashboard' || !adminAuthorized || (adminView !== 'employees' && adminView !== 'operations') || !supabase) return
    let cancelled=false
    setEmployeeLoading(true)
    supabase.from('hr_employees').select('id,employee_no,full_name,phone,job_title,employment_status,hire_date,hr_departments(name)').order('created_at',{ascending:false}).limit(500).then(({data,error})=>{
      if(cancelled)return
      if(error)setEmployeeError(error.message);else{setEmployeeRows(data||[]);setEmployeeError('')}
      setEmployeeLoading(false)
    })
    return()=>{cancelled=true}
  },[screen,adminAuthorized,adminView])

  useEffect(() => {
    if (screen !== 'dashboard' || !adminAuthorized || adminView !== 'operations' || !supabase) return
    let cancelled=false
    setOperationsLoading(true)
    Promise.all([
      supabase.from('hr_attendance').select('id,attendance_date,check_in,check_out,status,notes,hr_employees(employee_no,full_name)').order('attendance_date',{ascending:false}).limit(300),
      supabase.from('hr_leave_requests').select('id,leave_type,start_date,end_date,reason,status,hr_employees(employee_no,full_name)').order('created_at',{ascending:false}).limit(300)
    ]).then(([a,l])=>{
      if(cancelled)return
      if(a.error||l.error)setOperationsError(a.error?.message||l.error?.message||'تعذر تحميل البيانات')
      else{setAttendanceRows(a.data||[]);setLeaveRows(l.data||[]);setOperationsError('')}
      setOperationsLoading(false)
    })
    return()=>{cancelled=true}
  },[screen,adminAuthorized,adminView])

  useEffect(()=>{
    if(screen!=='dashboard'||!adminAuthorized||!supabase||!['contracts','cases','departments'].includes(adminView))return
    let cancelled=false
    Promise.all([
      supabase.from('hr_employee_contracts').select('id,contract_type,start_date,end_date,salary,hr_employees(employee_no,full_name)').order('created_at',{ascending:false}).limit(300),
      supabase.from('hr_employee_cases').select('id,case_type,subject,details,case_date,status,hr_employees(employee_no,full_name)').order('created_at',{ascending:false}).limit(300),
      supabase.from('hr_departments').select('id,name,code,manager_name,is_active').order('name')
    ]).then(([contracts,cases,depts])=>{if(cancelled)return;if(contracts.error||cases.error||depts.error)setHrModuleError(contracts.error?.message||cases.error?.message||depts.error?.message||'تعذر التحميل');else{setContractRows(contracts.data||[]);setCaseRows(cases.data||[]);setDepartmentRows(depts.data||[]);}})
    return()=>{cancelled=true}
  },[screen,adminAuthorized,adminView])
  useEffect(() => {
    if (screen !== 'dashboard' || !adminAuthorized || adminView !== 'audit' || !supabase) return
    let cancelled = false
    setAuditLoading(true)
    supabase.from('hr_audit_log').select('id,actor_id,action,entity_type,entity_id,details,created_at').order('created_at',{ascending:false}).limit(500).then(({data,error})=>{
      if(cancelled)return
      if(error)setDashboardError('تعذر تحميل سجل التدقيق: '+error.message)
      else{setAuditRows(data||[]);setDashboardError('')}
      setAuditLoading(false)
    })
    return()=>{cancelled=true}
  },[screen,adminAuthorized,adminView])

  useEffect(() => {
    if (screen !== 'dashboard' || !adminAuthorized || adminView !== 'ranking' || !supabase) return
    let cancelled = false
    setRankingLoading(true)
    supabase.rpc('get_admin_candidate_ranking', { p_variant_group: null }).then(({data,error})=>{
      if(cancelled)return
      if(error)setDashboardError('تعذر حساب المفاضلة الموزونة: '+error.message)
      else{setWeightedRanking(Array.isArray(data)?data.map((p:any)=>({...p,attempt_status:p.exam_status,scorePercent:Number(p.weighted_score)||0})):[]);setDashboardError('')}
      setRankingLoading(false)
    })
    return()=>{cancelled=true}
  },[screen,adminAuthorized,adminView])

  const rankedApplicants = weightedRanking
    .filter((p:any)=>rankingJobFilter==='all'||p.job_title===rankingJobFilter)
    .filter((p:any)=>p.scorePercent>=Number(rankingMinimum))
    .sort((a:any,b:any)=>b.scorePercent-a.scorePercent || Number(b.exam_pct)-Number(a.exam_pct))
  const openApplicantEvaluation = async (person:any) => {
    if (!supabase) return
    setEvaluationApplicant(person)
    setEvaluationNotice('')
    setEvaluationBusy(true)
    const {data,error}=await supabase.from('applicant_evaluations').select('practical_score,interview_score,qualification_score,notes').eq('applicant_id',person.id).maybeSingle()
    if(error){setEvaluationNotice('تعذر تحميل التقييم السابق: '+error.message)}
    else setEvaluationDraft({practical_score:String(data?.practical_score??0),interview_score:String(data?.interview_score??0),qualification_score:String(data?.qualification_score??0),notes:data?.notes||''})
    setEvaluationBusy(false)
  }
  const saveApplicantEvaluation = async () => {
    if(!supabase||!evaluationApplicant)return
    const values=[evaluationDraft.practical_score,evaluationDraft.interview_score,evaluationDraft.qualification_score].map(Number)
    if(values.some(v=>!Number.isFinite(v)||v<0||v>100)){setEvaluationNotice('كل درجة يجب أن تكون بين 0 و100.');return}
    setEvaluationBusy(true);setEvaluationNotice('')
    const {data:userData,error:userError}=await supabase.auth.getUser()
    if(userError||!userData.user){setEvaluationNotice('انتهت جلسة المدير. سجّل الدخول مجدداً قبل حفظ التقييم.');setEvaluationBusy(false);return}
    const payload={applicant_id:evaluationApplicant.id,evaluator_id:userData.user.id,practical_score:values[0],interview_score:values[1],qualification_score:values[2],notes:evaluationDraft.notes.trim(),updated_at:new Date().toISOString()}
    const result=await supabase.from('applicant_evaluations').upsert(payload,{onConflict:'applicant_id'})
    if(result.error){setEvaluationNotice('تعذر حفظ التقييم: '+result.error.message);setEvaluationBusy(false);return}
    const refreshed=await supabase.rpc('get_admin_candidate_ranking',{p_variant_group:null})
    if(!refreshed.error)setWeightedRanking(Array.isArray(refreshed.data)?refreshed.data.map((p:any)=>({...p,attempt_status:p.exam_status,scorePercent:Number(p.weighted_score)||0})):[])
    setEvaluationNotice('تم حفظ التقييم وتحديث المفاضلة.')
    setEvaluationBusy(false)
  }
  const rankingPendingReview = adminApplicants.filter((p:any)=>p.attempt_status==='pending_manual_review').length
  const rankingAverage = rankedApplicants.length ? Math.round(rankedApplicants.reduce((sum:number,p:any)=>sum+p.scorePercent,0)/rankedApplicants.length*100)/100 : 0
  const rankingJobs = [...new Set(adminApplicants.map((p:any)=>p.job_title).filter(Boolean))] as string[]
  const exportRanking = () => {
    const rows=[['الترتيب','اسم المتقدم','الوظيفة','الدرجة','الدرجة الكلية','النسبة المئوية','حالة الاختبار','قرار التوظيف'],
      ...rankedApplicants.map((p:any,i:number)=>[i+1,p.full_name,p.job_title,p.total_score,p.total_points,p.scorePercent+'%',p.attempt_status,hiringStatusLabels[p.hiring_status]||'جديد'])]
    const csv='\\uFEFF'+rows.map(row=>row.map((v:any)=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\\r\\n')
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}))
    const link=document.createElement('a');link.href=url;link.download='alwan-kanary-ranking.csv';link.click();URL.revokeObjectURL(url)
  }
  const hiringStatusLabels:Record<string,string>={new:'جديد',under_review:'قيد المراجعة',shortlisted:'مرشح',on_hold:'معلّق',rejected:'مرفوض',hired:'تم التوظيف'}
  const adminMetrics = {
    applicants:adminApplicants.length,
    attempts:adminApplicants.reduce((sum:number,p:any)=>sum+(p.attempts?.length||0),0),
    docs:adminApplicants.reduce((sum:number,p:any)=>sum+(p.documents?.length||0),0),
    missingCv:adminApplicants.filter((p:any)=>!(p.documents||[]).some((d:any)=>d.document_type==='cv')).length,
    pending:adminApplicants.reduce((sum:number,p:any)=>sum+(p.attempts||[]).reduce((n:number,t:any)=>n+(t.responses||[]).filter((r:any)=>r.requires_manual_grading && r.id && r.answer!==null && r.answer!=='' && r.grading_status!=='graded').length,0),0),
    unanswered:adminApplicants.reduce((sum:number,p:any)=>sum+(p.attempts||[]).reduce((n:number,t:any)=>n+(t.responses||[]).filter((r:any)=>!r.id || r.answer===null || r.answer==='').length,0),0)
  }
  const filteredFeedbackRows = feedbackRows.filter((f:any) => {
    const haystack=[f.feedback_type,f.difficulties,f.obstacles,(f.useful_features||[]).join(' '),f.suggestions,f.additional_notes].join(' ').toLowerCase()
    const query=feedbackSearch.trim().toLowerCase()
    const day=String(f.created_at||'').slice(0,10)
    return (!query || haystack.includes(query)) && (!feedbackFromDate || day>=feedbackFromDate) && (!feedbackToDate || day<=feedbackToDate)
  })
  const exportCandidateFeedback = () => {
    const rows=[['التاريخ','نوع الملاحظة','تقييم التجربة','الصعوبات','المعوقات','المميزات','الاقتراحات','ملاحظات أخرى'],
      ...filteredFeedbackRows.map((f:any)=>[new Date(f.created_at).toLocaleString('ar'),f.feedback_type,f.experience_rating,f.difficulties,f.obstacles,(f.useful_features||[]).join('، '),f.suggestions,f.additional_notes])]
    const csv='\\uFEFF'+rows.map(row=>row.map((v:any)=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\\r\\n')
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}))
    const link=document.createElement('a');link.href=url;link.download='alwan-kanary-candidate-feedback.csv';link.click();URL.revokeObjectURL(url)
  }
  const exportAdminApplicants = () => {
    const rows=[['الاسم','الوظيفة','الهوية','الجوال','البريد','المدينة','الحالة','الدرجة','الدرجة الكلية','عدد الملفات','عدد المحاولات'],
      ...filteredAdminApplicants.map((p:any)=>[p.full_name,p.job_title,p.national_id,p.phone,p.email,p.city,p.attempt_status,p.total_score,p.total_points,p.documents?.length||0,p.attempts?.length||0])]
    const csv='\\uFEFF'+rows.map(row=>row.map((v:any)=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\\r\\n')
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}))
    const link=document.createElement('a');link.href=url;link.download='alwan-kanary-applicants.csv';link.click();URL.revokeObjectURL(url)
  }

  const startExam = async (event: React.FormEvent) => {
    event.preventDefault()
    if (registrationLoading) return
    const normalizedName = name.trim().replace(/\s+/g, ' ')
    if (normalizedName.split(' ').length < 4) { setRegistrationNotice('الاسم الرباعي إلزامي. أدخل أربعة أسماء على الأقل كما هي في الهوية.'); return }
    if (!/^\d{11}$/.test(nationalId)) { setRegistrationNotice('الرقم الوطني يجب أن يتكون من 11 رقماً مطابقاً للبطاقة الشخصية.'); return }
    if (email.trim() && !/^[^\s@]+@[^\s@]+[.][^\s@]{2,}$/.test(email.trim())) { setRegistrationNotice('صيغة البريد الإلكتروني غير صحيحة. اترك الحقل فارغاً إذا لم يتوفر لديك بريد.'); return }
    const applicantAge = Number(profile.age)
    if (!Number.isInteger(applicantAge) || applicantAge < 22 || applicantAge > 75) { setRegistrationNotice('أدخل عمرك الصحيح بالأرقام، ويشترط ألا يقل عن 22 سنة.'); return }
    if (phone.length !== 9) { setRegistrationNotice('رقم الجوال يجب أن يتكون من 9 أرقام بعد مفتاح اليمن.'); return }
    if (!profile.qualification || !profile.major) { setRegistrationNotice('اختر المؤهل العلمي ثم التخصص العلمي من القوائم قبل بدء التقديم.'); return }
    if (!supabase) {
      setRegistrationNotice('تعذر الاتصال بقاعدة البيانات. يرجى المحاولة لاحقاً.')
      return
    }
    setRegistrationLoading(true)
    setRegistrationNotice('جارٍ تسجيل بياناتك وإنشاء رابط الاختبار...')
    try {
      const { data, error } = await supabase.rpc('register_applicant_and_create_test_link_v2', {
        p_full_name: normalizedName, p_national_id: nationalId, p_phone: phone,
        p_email: email.trim() || null, p_job_title: position, p_profile: profile,
      })
      if (error || !data?.access_token || !data?.applicant_id) {
        const detail = error?.message || (!data ? 'لم تُرجع قاعدة البيانات نتيجة التسجيل.' : 'استجابة التسجيل ناقصة: لم يصل رابط الاختبار أو رقم المتقدم.')
        setRegistrationNotice('تعذر إكمال التسجيل: ' + detail)
        return
      }
      const selectedFiles = Object.entries(applicantFiles).flatMap(([documentType, files]) => (files || []).map(file => ({ documentType, file })))
      if (selectedFiles.length) {
        try {
          setCandidateUploadNotice('جارٍ حفظ صورة الهوية والمرفقات إن وجدت...')
          const documentRows: any[] = []
          for (const { documentType, file } of selectedFiles) {
            const path = `applicants/${data.applicant_id}/${data.access_token}/${crypto.randomUUID()}-${file.name.replace(/[^\\p{L}\\p{N}._-]/gu, '_')}`
            const { error: uploadError } = await supabase!.storage.from('applicant-files').upload(path, file, { upsert: false, contentType: file.type })
            if (uploadError) throw new Error(uploadError.message)
            documentRows.push({ document_type: documentType, file_name: file.name, file_path: path, mime_type: file.type, size_bytes: file.size })
          }
          const { error: saveError } = await supabase!.rpc('save_candidate_applicant_documents', { p_token: data.access_token, p_documents: documentRows })
          if (saveError) throw new Error(saveError.message)
          setCandidateUploadNotice('تم حفظ المرفقات. حالة مراجعة الهوية لا تمنع دخول الاختبار حالياً.')
        } catch (uploadError) {
          setCandidateUploadNotice('تم التسجيل، لكن تعذر حفظ صورة الهوية أو أحد المرفقات. يمكنك استكمالها لاحقاً عبر إدارة الموارد البشرية.')
        }
      } else {
        setCandidateUploadNotice('تم التسجيل دون إرفاق صورة الهوية. يمكنك إضافتها لاحقاً، ولن يتعطل دخولك للاختبار.')
      }
      const testUrl = `${window.location.origin}/?token=${data.access_token}`
      setTestLink(testUrl)
      setRegistrationNotice('تم تسجيلك بنجاح. يمكنك دخول الاختبار الآن. ستتم مراجعة بيانات الهوية بصورة مستقلة.')
      window.history.replaceState({}, '', `/?token=${data.access_token}`)
      await loadExamByToken(data.access_token)
    } catch (error) {
      setRegistrationNotice(error instanceof Error ? error.message : 'حدث خلل مؤقت أثناء التسجيل. يرجى المحاولة مرة أخرى.')
    } finally {
      setRegistrationLoading(false)
    }
  }

  const submitExam = async () => {
    if (!supabase || !testToken || !attemptId) {
      setExamError('تعذر التحقق من محاولة الاختبار. لا تغلق الصفحة، وأعد فتح رابط الاختبار.')
      return
    }
    setExamError('')
    const { data, error } = await supabase.rpc('submit_exam_by_test_token', {
      p_token: testToken,
      p_attempt_id: attemptId,
      p_answers: answers,
    })
    if (error) {
      setExamError('تعذر حفظ الإجابات: ' + error.message)
      return
    }
    setFinalObjectiveScore(Number(data?.objective_score || 0))
    setFinalObjectiveTotal(Number(data?.objective_total_points ?? data?.total_points ?? testQuestions.reduce((sum, question) => sum + Number(question.points || 0), 0) ?? 100))
    setFinalResultGrade(String(data?.objective_grade || ''))
    setFinalResultPending(Boolean(data?.pending_manual_review))
    try { localStorage.removeItem(`alwan-exam-progress:${testToken}`) } catch { /* لا يؤثر على تسليم الاختبار */ }
    window.history.replaceState({}, '', '/?review=' + testToken)
    setScreen('result')
  }

  submitExamRef.current = submitExam

  if (screen === 'auditor') return <PlatformAuditorPortal />

  if (screen === 'reset') {
    return (
      <div className="result-shell admin-auth-shell" dir="rtl"><ScreenNavigation onBack={() => { window.history.pushState({}, '', '/'); setScreen('home') }} onHome={() => { window.history.pushState({}, '', '/'); setScreen('home') }} onExit={() => { window.history.pushState({}, '', '/'); setScreen('home') }} />
        <form className="result-card admin-auth-card" onSubmit={saveNewPassword}>
          <div className="result-icon"><ShieldCheck size={38} /></div>
          <span className="eyebrow">استعادة الحساب</span>
          <h1>تعيين كلمة مرور جديدة</h1>
          <p>أدخل كلمة مرور جديدة لحساب مدير منصة ألوان الكناري.</p>
          <label>كلمة المرور الجديدة<input type="password" autoComplete="new-password" value={resetPassword} onChange={(e) => setResetPassword(e.target.value)} minLength={8} required /></label>
          <label>تأكيد كلمة المرور<input type="password" autoComplete="new-password" value={resetConfirm} onChange={(e) => setResetConfirm(e.target.value)} minLength={8} required /></label>
          {adminError && <p role="alert" className="setup-note">{adminError}</p>}
          {resetNotice && <p role="status" className="setup-note">{resetNotice}</p>}
          <button className="primary-btn" type="submit" disabled={adminLoading}>{adminLoading ? 'جارٍ الحفظ...' : 'حفظ كلمة المرور الجديدة'}</button>
        </form>
      </div>
    )
  }

  if (screen === 'employeeSignup' || screen === 'employeeVerify') {
    const verifying = screen === 'employeeVerify'
    return <main className="employee-portal-shell" dir="rtl"><ScreenNavigation onBack={() => { setEmployeeNotice(''); setScreen(verifying ? 'employeeSignup' : 'portal') }} onHome={() => { window.history.pushState({}, '', '/'); setScreen('home') }} onExit={() => { window.history.pushState({}, '', '/'); setScreen('home') }} /><section className="employee-setup-screen">
      <button type="button" className="employee-setup-back" onClick={() => { setEmployeeNotice(''); setScreen(verifying ? 'employeeSignup' : 'portal') }}><ArrowRight size={17}/> {verifying ? 'العودة للخطوة السابقة' : 'العودة للواجهة الرئيسية'}</button>
      <form className="employee-setup-card" onSubmit={verifying ? verifyEmployeeRegistration : startEmployeeRegistration}>
        <div className="employee-setup-icon">{verifying ? <CheckCircle2 size={28}/> : <ShieldCheck size={28}/>}</div>
        <span className="employee-portal-eyebrow">تسجيل الموظفين الرسميين</span><h1>{verifying ? 'إنشاء كلمة مرور الحساب' : 'إنشاء حساب موظف'}</h1>
        <p>{verifying ? 'أنشئ كلمة مرور خاصة بك. بعد الإرسال سيصل طلبك إلى مدير المنصة للمراجعة والاعتماد اليدوي.' : 'أدخل بياناتك الوظيفية كما هي في الواقع، وستراجعها إدارة المنصة قبل تفعيل الحساب.'}</p>
        {!verifying ? <><label>الكود الوظيفي<input inputMode="numeric" value={employeeCode} onChange={e => setEmployeeCode(e.target.value.replace(/\D/g,'').slice(0,8))} placeholder="مثال: 1001" required minLength={4}/></label><label>الاسم الرباعي<input value={employeeFullName} onChange={e => setEmployeeFullName(e.target.value)} placeholder="الاسم كما هو في سجل الشركة" required minLength={5}/></label>
          <label>الإدارة<input value={employeeDepartment} onChange={e => setEmployeeDepartment(e.target.value)} placeholder="الإدارة التي تتبع لها" required/></label>
          <label>القسم<input value={employeeSection} onChange={e => setEmployeeSection(e.target.value)} placeholder="القسم الفعلي الذي تعمل فيه" required/></label>
          <label>الوردية<select value={employeeShift} onChange={e => setEmployeeShift(e.target.value)} required><option value="">اختر الوردية</option><option value="صباحية">صباحية</option><option value="مسائية">مسائية</option><option value="ليلية">ليلية</option><option value="إدارية">إدارية</option><option value="متغيرة">متغيرة</option></select></label>
          <label>المسمى الوظيفي<input value={employeeJobTitle} onChange={e => setEmployeeJobTitle(e.target.value)} placeholder="مثال: عامل، مشغل، مساعد..." required/></label>
          <label>الفئة الوظيفية<select value={employeeCategory} onChange={e => setEmployeeCategory(e.target.value)}><option value="worker">عمالة</option><option value="supervisor">مشرف</option><option value="administrative">إداري</option></select></label>
          <label>اسم المسؤول المباشر<input value={employeeDirectManagerName} onChange={e => setEmployeeDirectManagerName(e.target.value)} placeholder="اسم المسؤول المباشر كما هو في الشركة" required/></label>
          <div className="employee-setup-hint"><ShieldCheck size={16}/> لا يلزم بريد إلكتروني أو رقم جوال أو رمز تحقق. بعد إنشاء كلمة المرور يراجع مدير المنصة بيانات الموظف ويعتمد الحساب يدوياً قبل تفعيل الدخول.</div></> : <><label>كلمة المرور<input type="password" autoComplete="new-password" value={employeePassword} onChange={e => setEmployeePassword(e.target.value)} placeholder="10 أحرف على الأقل" required minLength={10}/></label><label>تأكيد كلمة المرور<input type="password" autoComplete="new-password" value={employeePasswordConfirm} onChange={e => setEmployeePasswordConfirm(e.target.value)} placeholder="أعد كتابة كلمة المرور" required minLength={10}/></label><div className="employee-setup-hint"><ShieldCheck size={16}/> بعد التسجيل يبقى الحساب بانتظار اعتماد مدير المنصة.</div></>}
        {employeeNotice && <p role="status" className={'employee-setup-message ' + employeeNoticeType}>{employeeNotice}</p>}
        <button className="employee-portal-primary" type="submit" disabled={employeeBusy}>{employeeBusy ? 'جارٍ المعالجة...' : verifying ? 'إنشاء الحساب وإرسال طلب الاعتماد' : 'متابعة التسجيل'}</button>
      </form></section></main>
  }
  if (screen === 'employeeHome') return <main className="employee-portal-shell" dir="rtl"><ScreenNavigation onBack={() => { setScreen('portal') }} onHome={() => { window.history.pushState({}, '', '/'); setScreen('home') }} onExit={() => { void supabase?.auth.signOut(); setActiveEmployeeAccount(null); window.history.pushState({}, '', '/'); setScreen('home') }} /><div className="employee-account-welcome"><div><b>مرحباً بك في خدمات الموظفين</b><span>الكود الوظيفي: {activeEmployeeAccount?.employee_code} · {activeEmployeeAccount?.employee?.full_name || ''}</span><small>الصلاحية: {activeEmployeeAccount?.access_scope === 'direct_manager' ? 'طلب إجازة واعتماد طلبات الموظفين التابعين لك' : 'طلب إجازة فقط'}</small></div><button className="employee-portal-secondary" onClick={async () => { await supabase?.auth.signOut(); setActiveEmployeeAccount(null); setScreen('portal') }}>تسجيل الخروج</button></div><LeaveManagement mode="employee" /></main>

  if (screen === 'home') {
    return (
      <main className="public-home-shell" dir="rtl">
        <header className="public-home-header">
          <a className="public-home-brand" href="/" aria-label="الصفحة الرئيسية لمنصة ألوان الكناري">
            <img src={COMPANY_LOGO_DATA_URI} alt="شعار شركة ألوان الكناري للصناعات الغذائية" />
            <span><strong>{platformSettings.company_name}</strong><small>المنصة الرقمية الرسمية</small></span>
          </a>
          <button type="button" className="public-home-admin" onClick={() => { window.location.href = '/admin' }}>
            <ShieldCheck size={18}/> دخول الإدارة
          </button>
        </header>
        <section className="public-home-hero">
          <div className="public-home-hero-copy">
            <span className="public-home-eyebrow">بوابة رقمية موحدة</span>
            <h1>مرحباً بكم في <strong>ألوان الكناري للصناعات الغذائية</strong></h1>
            <p className="public-home-welcome">يسعدنا استقبالكم في منصتنا الرقمية؛ بوابتكم الموحدة لخدمات التوظيف والموظفين والإدارة. نتطلع إلى خدمتكم وتقديم تجربة سهلة ومنظمة.</p>
            <p className="public-home-slogan">سلامة غذائكم عهدنا، وجودتنا عنوان تميّزنا.</p>
            <div className="public-home-hero-actions">
              <button type="button" className="public-home-primary" onClick={() => { window.history.pushState({}, '', '/apply'); setCandidateEntryTab('register'); setScreen('register') }}>
                ابدأ التقديم الآن <ArrowLeft size={18}/>
              </button>
              <button type="button" className="public-home-secondary" onClick={() => { window.history.pushState({}, '', '/portal'); setScreen('portal') }}>
                بوابة الموظفين <UserRound size={18}/>
              </button>
            </div>
          </div>
          <div className="public-home-hero-mark" aria-hidden="true">
            <div className="public-home-mark-orbit"></div>
            <img src={COMPANY_LOGO_DATA_URI} alt="" />
            <span>ألوان الكناري</span>
            <small>نحو تجربة عمل أكثر تنظيماً</small>
          </div>
        </section>
        <section className="public-home-services" aria-labelledby="public-home-services-title">
          <div className="public-home-section-heading">
            <span>اختر بوابتك</span>
            <h2 id="public-home-services-title">كيف يمكننا مساعدتك؟</h2>
            <p>اختر المسار المناسب للوصول إلى الخدمة المطلوبة.</p>
          </div>
          <div className="public-home-service-grid">
            <article className="public-home-service-card candidate">
              <div className="public-home-card-top"><span className="public-home-level">01 <small>بوابة خارجية</small></span><span className="public-home-service-icon candidate" aria-label="أيقونة تقديم طلب وظيفة"><img src={COMPANY_LOGO_DATA_URI} alt="شعار ألوان الكناري"/><span className="public-home-symbol"><UserPlus size={21}/></span><span className="public-home-icon-caption">التوظيف</span></span></div>
              <span className="public-home-card-kicker">CAREERS PORTAL</span>
              <h3>بوابة المتقدمين للوظائف</h3>
              <p>تقديم الطلبات الوظيفية، استكمال البيانات، وبدء الاختبارات المخصصة للمتقدمين.</p>
              <button type="button" onClick={() => { window.history.pushState({}, '', '/apply'); setCandidateEntryTab('register'); setScreen('register') }}>الدخول إلى بوابة التقديم <ArrowLeft size={18}/></button>
            </article>
            <article className="public-home-service-card employee">
              <div className="public-home-card-top"><span className="public-home-level">02 <small>بوابة داخلية</small></span><span className="public-home-service-icon employee" aria-label="أيقونة خدمات الموظفين"><img src={COMPANY_LOGO_DATA_URI} alt="شعار ألوان الكناري"/><span className="public-home-symbol"><IdCard size={21}/></span><span className="public-home-icon-caption">الموظفون</span></span></div>
              <span className="public-home-card-kicker">EMPLOYEE SERVICES</span>
              <h3>خدمات الموظفين الرسميين</h3>
              <p>الوصول إلى الحساب الوظيفي المعتمد ومتابعة الخدمات والطلبات الداخلية.</p>
              <button type="button" onClick={() => { window.history.pushState({}, '', '/portal'); setScreen('portal') }}>دخول الموظفين <ArrowLeft size={18}/></button>
            </article>
            <article className="public-home-service-card admin">
              <div className="public-home-card-top"><span className="public-home-level">03 <small>وصول محمي</small></span><span className="public-home-service-icon admin" aria-label="أيقونة الإدارة المحمية"><img src={COMPANY_LOGO_DATA_URI} alt="شعار ألوان الكناري"/><span className="public-home-symbol"><ShieldCheck size={21}/></span><span className="public-home-icon-caption">الإدارة</span></span></div>
              <span className="public-home-card-kicker">ADMINISTRATION</span>
              <h3>الإدارة والموارد البشرية</h3>
              <p>مساحة إدارية محمية لإدارة التوظيف والاختبارات والموارد البشرية.</p>
              <button type="button" onClick={() => { window.location.href = '/admin' }}>دخول الإدارة <ArrowLeft size={18}/></button>
            </article>
          </div>
        </section>
        <section className="public-home-trust">
          <div><ShieldCheck size={22}/><span><strong>مسارات وصول منفصلة</strong><small>لكل فئة بوابتها وخدماتها المخصصة.</small></span></div>
          <div><BriefcaseBusiness size={22}/><span><strong>خدمات التوظيف والموارد البشرية</strong><small>من نقطة دخول موحدة للمنصة.</small></span></div>
          <div><CheckCircle2 size={22}/><span><strong>واجهة عربية سهلة</strong><small>مصممة للاستخدام عبر الهاتف والحاسوب.</small></span></div>
        </section>
        <footer className="public-home-footer">
          <span>© شركة ألوان الكناري للصناعات الغذائية — جميع الحقوق محفوظة</span>
          <span>منصة ألوان الكناري الرقمية</span>
        </footer>
      </main>
    )
  }

  if (screen === 'portal') {
    return (
      <main className="employee-portal-shell" dir="rtl">
        <ScreenNavigation onBack={() => { window.history.pushState({}, '', '/'); setScreen('home') }} onHome={() => { window.history.pushState({}, '', '/'); setScreen('home') }} onExit={() => { window.history.pushState({}, '', '/'); setScreen('home') }} />
        <header className="employee-portal-header">
          <div className="employee-portal-brand">
            <img src={COMPANY_LOGO_DATA_URI} alt="شعار شركة ألوان الكناري للصناعات الغذائية" />
            <div><strong>{platformSettings.company_name}</strong><span>منصة ألوان الكناري الرقمية</span></div>
          </div>
          <button type="button" className="employee-portal-admin-link" onClick={() => { window.location.href = '/admin' }}>دخول الإدارة</button>
        </header>
        <section className="employee-portal-main">
          <div className="employee-portal-intro">
            <span className="employee-portal-eyebrow">بوابتك الرسمية للخدمات الرقمية</span>
            <h1>مرحباً بك في <strong>منصة ألوان الكناري</strong></h1>
            <p>بوابة موحدة وآمنة للموظفين الرسميين والمتقدمين للوظائف.</p>
          </div>
          <div className="employee-portal-grid">
            <section className="employee-portal-card employee-portal-login">
              <div className="employee-portal-card-heading"><span className="employee-portal-feature-icon employee"><IdCard size={25}/></span><div><h2>دخول الموظفين الرسميين</h2><p>للموظفين الذين تم إنشاء حساباتهم واعتمادها.</p></div></div>
              <form onSubmit={signInEmployee}>
                <label>اسم المستخدم (الكود الوظيفي)<input inputMode="numeric" autoComplete="username" value={employeeLoginCode} onChange={e => setEmployeeLoginCode(e.target.value.replace(/\D/g,'').slice(0,8))} placeholder="أدخل كودك الوظيفي" required /></label>
                <label>كلمة المرور<input type="password" autoComplete="current-password" value={employeeLoginPassword} onChange={e => setEmployeeLoginPassword(e.target.value)} placeholder="أدخل كلمة المرور" required /></label>
                {employeeNotice && <p role="status" className={'employee-setup-message ' + employeeNoticeType}>{employeeNotice}</p>}
                <button type="submit" className="employee-portal-primary" disabled={employeeBusy}>{employeeBusy ? 'جارٍ التحقق...' : 'تسجيل الدخول'}</button>
              </form>
              <button type="button" className="employee-portal-secondary" onClick={() => { setEmployeeNotice(''); setEmployeeCode(''); setEmployeeFullName(''); setScreen('employeeSignup') }}>إنشاء حساب موظف رسمي</button>
            </section>
            <section className="employee-portal-card employee-portal-candidate">
              <div className="employee-portal-card-heading"><span className="employee-portal-feature-icon candidate"><UserPlus size={25}/></span><div><h2>بوابة المتقدمين الجدد</h2><p>للتسجيل في الوظائف وإجراء الاختبارات.</p></div></div>
              <div className="employee-portal-candidate-mark">＋</div>
              <p>إذا كنت تتقدم للعمل في الشركة ولم يسبق لك التسجيل، انتقل إلى بوابة التقديم.</p>
              <button type="button" className="employee-portal-primary" onClick={() => { setCandidateEntryTab('register'); setScreen('register') }}>متقدم جديد</button>
            </section>
          </div>
          <section className="employee-portal-location">
            <div className="employee-portal-location-icon"><Building2 size={23}/></div>
            <div><strong>موقع الشركة</strong><p>الجمهورية اليمنية – محافظة إب – مديرية ريف إب – منطقة السحول – نقطة الأميرة – مدخل شعب يافع.</p></div>
            <a href="https://www.google.com/maps/search/?api=1&query=%D9%86%D9%82%D8%B7%D8%A9%20%D8%A7%D9%84%D8%A3%D9%85%D9%8A%D8%B1%D8%A9%20%D9%85%D8%AF%D8%AE%D9%84%20%D8%B4%D8%B9%D8%A8%20%D9%8A%D8%A7%D9%81%D8%B9%20%D8%A7%D9%84%D8%B3%D8%AD%D9%88%D9%84%20%D8%A5%D8%A8%20%D8%A7%D9%84%D9%8A%D9%85%D9%86" target="_blank" rel="noreferrer">عرض الموقع على الخريطة</a>
          </section>
        </section>
        <footer className="employee-portal-footer">© {new Date().getFullYear()} شركة ألوان الكناري للصناعات الغذائية — جميع الحقوق محفوظة</footer>
      </main>
    )
  }

  if (screen === 'login') {
    return (
      <main className="admin-auth-shell" dir="rtl">
        <ScreenNavigation onBack={() => { window.history.pushState({}, '', '/'); setScreen('home') }} onHome={() => { window.history.pushState({}, '', '/'); setScreen('home') }} onExit={() => { window.history.pushState({}, '', '/'); setScreen('home') }} />
        <div className="admin-auth-layout">
          <section className="admin-auth-brand-panel">
            <img className="company-logo admin-auth-brand-logo" src={COMPANY_LOGO_DATA_URI} alt="شعار شركة ألوان الكناري للصناعات الغذائية" />
            <span className="admin-auth-kicker">شركة ألوان الكناري للصناعات الغذائية</span>
            <h1>بوابة الإدارة<br /><strong>والتحكم بالمنصة</strong></h1>
            <p>مساحة عمل آمنة لإدارة طلبات التوظيف والاختبارات ومراجعة نتائج المفاضلة.</p>
            <div className="admin-auth-security"><ShieldCheck size={19} /><span>دخول مخصص للمستخدمين الإداريين المعتمدين</span></div>
          </section>
          <section className="admin-auth-form-panel">
            <form className="admin-auth-card" onSubmit={(event) => { event.preventDefault(); void signInAdmin() }}>
              <div className="admin-auth-form-heading">
                <span>مرحباً بعودتك</span>
                <h2>تسجيل دخول الإدارة</h2>
                <p>أدخل بيانات حساب الإدارة للمتابعة إلى لوحة التحكم.</p>
              </div>
              <label className="admin-auth-field">اسم المستخدم
                <input type="text" autoComplete="username" value={adminUsername} onChange={(e) => setAdminUsername(e.target.value)} placeholder="alwan.admin" required />
              </label>
              <label className="admin-auth-field">كلمة المرور
                <input type="password" autoComplete="current-password" value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} placeholder="أدخل كلمة المرور" required />
              </label>
              <button className="forgot-password" type="button" onClick={requestPasswordReset} disabled={adminLoading}>نسيت كلمة المرور؟</button>
              {resetNotice && <p role="status" className="admin-auth-message success">{resetNotice}</p>}
              {adminError && <p role="alert" className="admin-auth-message error">{adminError}</p>}
              <button className="primary-btn admin-auth-submit" type="submit" disabled={adminLoading}>
                {adminLoading ? 'جارٍ التحقق من الحساب...' : 'دخول إلى لوحة الإدارة'}
              </button>
              <div className="admin-auth-footnote"><ShieldCheck size={15} /><span>تتم مراجعة صلاحية الحساب قبل فتح لوحة الإدارة.</span></div>
              <button type="button" className="forgot-password" onClick={() => { window.history.pushState({}, '', '/auditor'); setScreen('auditor') }}>دخول الموظف المفوض بحسابه الوظيفي الرسمي — بوابة الإدارة المفوضة</button>
            </form>
          </section>
        </div>
        <footer className="admin-auth-footer">© شركة ألوان الكناري للصناعات الغذائية — منصة التوظيف والمفاضلة</footer>
      </main>
    )
  }

  if (screen === 'dashboard' && adminAuthorized) {
    return (
      <div className="app-shell dashboard-shell" dir="rtl">
        <aside className="sidebar">
          <div className="brand"><img className="company-logo sidebar-company-logo" src={COMPANY_LOGO_DATA_URI} alt="شعار شركة ألوان الكناري"/><div><strong>ألوان الكناري</strong><span>بوابة التوظيف</span></div></div>
          <nav aria-label="قائمة الإدارة">
            <button title="الرئيسية" aria-label="الرئيسية" className={adminView==='home'?'nav-item active':'nav-item'} onClick={() => {navigateAdminView('home');window.scrollTo({top:0,behavior:'smooth'})}}><span className="nav-icon nav-icon--dashboard"><LayoutDashboard size={20}/></span><span>الرئيسية</span></button>
            <button title="ملفات المتقدمين" aria-label="ملفات المتقدمين" className="nav-item" onClick={() => {navigateAdminView('overview');window.setTimeout(()=>document.getElementById("applicants-table")?.scrollIntoView({behavior:"smooth"}),50)}}><span className="nav-icon nav-icon--applicants"><Users size={20}/></span><span>ملفات المتقدمين</span></button>
            <button title="ترتيب المتقدمين" aria-label="ترتيب المتقدمين" className={adminView==='ranking'?'nav-item active':'nav-item'} onClick={()=>navigateAdminView('ranking')}><span className="nav-icon nav-icon--ranking"><ClipboardList size={20}/></span><span>ترتيب المتقدمين</span></button>
            <button title="التقارير والتحليلات" aria-label="التقارير والتحليلات" className={adminView==='reports'?'nav-item active':'nav-item'} onClick={()=>{navigateAdminView('reports');setReportsMode('analytics');window.scrollTo({top:0,behavior:'smooth'})}}><span className="nav-icon nav-icon--reports"><BarChart3 size={20}/></span><span>التقارير والتحليلات</span></button>
            <button title="إدارة الموظفين" aria-label="إدارة الموظفين" className={adminView==='employees'?'nav-item active':'nav-item'} onClick={()=>navigateAdminView('employees')}><span className="nav-icon nav-icon--employees"><BriefcaseBusiness size={20}/></span><span>إدارة الموظفين</span></button>
            <button title="الحضور والإجازات" aria-label="الحضور والإجازات" className={adminView==='operations'?'nav-item active':'nav-item'} onClick={()=>navigateAdminView('operations')}><span className="nav-icon nav-icon--attendance"><CalendarDays size={20}/></span><span>الحضور والإجازات</span></button>
            <button title="الإجازات والبدلاء" aria-label="الإجازات والبدلاء" className={adminView==='leaves'?'nav-item active':'nav-item'} onClick={()=>navigateAdminView('leaves')}><span className="nav-icon nav-icon--leaves"><ClipboardCheck size={20}/></span><span>الإجازات والبدلاء</span></button>
            <button title="العقود" aria-label="العقود" className={adminView==='contracts'?'nav-item active':'nav-item'} onClick={()=>navigateAdminView('contracts')}><span className="nav-icon nav-icon--contracts"><FileSignature size={20}/></span><span>العقود</span></button>
            <button title="الشكاوى والتحقيقات" aria-label="الشكاوى والتحقيقات" className={adminView==='cases'?'nav-item active':'nav-item'} onClick={()=>navigateAdminView('cases')}><span className="nav-icon nav-icon--cases"><MessageSquareWarning size={20}/></span><span>الشكاوى والتحقيقات</span></button>
            <button title="الإدارات والأقسام" aria-label="الإدارات والأقسام" className={adminView==='departments'?'nav-item active':'nav-item'} onClick={()=>navigateAdminView('departments')}><span className="nav-icon nav-icon--departments"><Building2 size={20}/></span><span>الإدارات والأقسام</span></button>
            <button title="سجل التدقيق والأمن" aria-label="سجل التدقيق والأمن" className={adminView==='audit'?'nav-item active':'nav-item'} onClick={()=>navigateAdminView('audit')}><span className="nav-icon nav-icon--audit"><ShieldAlert size={20}/></span><span>سجل التدقيق والأمن</span></button>
            <button title="منح الصلاحيات والاعتماد" aria-label="منح الصلاحيات والاعتماد" className={adminView==='approvals'?'nav-item active':'nav-item'} onClick={()=>{setApprovalTab('employeeAccounts');navigateAdminView('approvals');void loadEmployeeAccountRequests();void loadExamExceptions();setRetakeLoading(true);void supabase!.rpc('get_admin_exam_retake_requests').then(({data,error})=>{if(error)setDashboardError('تعذر تحميل طلبات إعادة الاختبار: '+error.message);else setRetakeRows(data||[]);setRetakeLoading(false)})}}><span className="nav-icon nav-icon--security"><ShieldCheck size={20}/></span><span>منح الصلاحيات والاعتماد</span></button>
            <button title="إدارة صلاحيات الوصول" aria-label="إدارة صلاحيات الوصول" className={adminView==='platformAccess'?'nav-item active':'nav-item'} onClick={()=>navigateAdminView('platformAccess')}><span className="nav-icon nav-icon--security"><ShieldCheck size={20}/></span><span>إدارة صلاحيات الوصول</span></button>
            <button title="المراسلات الرقابية" aria-label="المراسلات الرقابية" className={adminView==='correspondence'?'nav-item active':'nav-item'} onClick={()=>navigateAdminView('correspondence')}><span className="nav-icon nav-icon--security"><MessageSquareText size={20}/></span><span>المراسلات الرقابية</span></button>
            <button title="بوابة الإدارة المفوضة" aria-label="بوابة الإدارة المفوضة" className="nav-item" onClick={()=>{window.history.pushState({}, '', '/auditor');setScreen('auditor')}}><span className="nav-icon nav-icon--security"><ShieldCheck size={20}/></span><span>بوابة الإدارة المفوضة</span></button>
            <button title="آراء ومقترحات المتقدمين" aria-label="آراء ومقترحات المتقدمين" className={adminView==='feedback'?'nav-item active':'nav-item'} onClick={async()=>{navigateAdminView('feedback');setFeedbackLoading(true);const {data,error}=await supabase!.from('candidate_platform_feedback').select('id,created_at,feedback_type,experience_rating,difficulties,obstacles,useful_features,suggestions,additional_notes,specialty_label').order('created_at',{ascending:false}).limit(500);if(error)setDashboardError('تعذر تحميل آراء المتقدمين: '+error.message);else{setFeedbackRows(data||[]);setDashboardError('')}setFeedbackLoading(false)}}><span className="nav-icon nav-icon--feedback"><MessageSquareText size={20}/></span><span>آراء المتقدمين</span></button>
            <button title="مركز المعالجة بالذكاء الاصطناعي" aria-label="مركز المعالجة بالذكاء الاصطناعي" className={adminView==='buildCenter'?'nav-item active':'nav-item'} onClick={()=>{navigateAdminView('buildCenter');window.scrollTo({top:0,behavior:'smooth'})}}><span className="nav-icon nav-icon--security"><Activity size={20}/></span><span>مركز المعالجة بالذكاء الاصطناعي</span></button>
            <button title="إعدادات المنصة والتطبيق" aria-label="إعدادات المنصة والتطبيق" className={adminView==='settings'?'nav-item active':'nav-item'} onClick={()=>{navigateAdminView('settings');window.scrollTo({top:0,behavior:'smooth'})}}><span className="nav-icon nav-icon--settings"><SlidersHorizontal size={20}/></span><span>إعدادات المنصة</span></button>
            <button title="مركز الإدارة والحماية" aria-label="مركز الإدارة والحماية" className={adminView==='control'?'nav-item active':'nav-item'} onClick={()=>{navigateAdminView('control');window.scrollTo({top:0,behavior:'smooth'})}}><span className="nav-icon nav-icon--security"><ShieldCheck size={20}/></span><span>مركز الإدارة والحماية</span></button>
            <button title="الاختبارات والإحصائيات" aria-label="الاختبارات والإحصائيات" className="nav-item" onClick={() => {navigateAdminView('overview');window.setTimeout(()=>document.getElementById("stats-grid")?.scrollIntoView({behavior:"smooth"}),50)}}><span className="nav-icon nav-icon--stats"><Activity size={20}/></span><span>الاختبارات والإحصائيات</span></button>
            <button title="نماذج الاختبارات المتعددة" aria-label="نماذج الاختبارات المتعددة" className="nav-item" onClick={() => {navigateAdminView('overview');window.setTimeout(()=>document.getElementById("question-bank")?.scrollIntoView({behavior:"smooth"}),50)}}><span className="nav-icon nav-icon--models"><Layers3 size={20}/></span><span>نماذج الاختبارات</span></button>
          </nav>
          <button className="nav-item logout" onClick={async () => { if (!supabase) { setAdminError('تعذر الاتصال بخدمة تسجيل الخروج.'); return } const { error } = await supabase.auth.signOut({ scope: 'local' }); if (error) { setAdminError('تعذر إنهاء الجلسة بأمان. حاول مرة أخرى.'); return } setAdminAuthorized(false); window.location.replace('/') }}><LogOut size={19} /> خروج</button>
        </aside>
        <main className="dashboard-main">
          <header className="dashboard-header"><div className="dashboard-heading-brand"><img className="company-logo dashboard-company-logo" src={COMPANY_LOGO_DATA_URI} alt="شعار شركة ألوان الكناري"/><div><span>مرحباً بك</span><h1>لوحة الموارد البشرية</h1></div></div><div className="dashboard-header-actions"><button className="install-app-btn admin-open-exams-btn" type="button" onClick={async()=>{navigateAdminView('overview');setQuestionBankLoading(true);setQuestionBankError('');const {data,error}=await supabase!.rpc('get_admin_question_bank');if(error)setQuestionBankError('تعذر فتح الاختبارات: '+error.message);else setQuestionBank(data||[]);setQuestionBankLoading(false);window.setTimeout(()=>document.getElementById('question-bank')?.scrollIntoView({behavior:'smooth',block:'start'}),140)}}><FileText size={17}/> فتح الاختبارات</button><button className="install-app-btn notification-center-trigger" type="button" onClick={()=>{setNotificationsOpen(true);void loadNotificationPreferences()}}><Bell size={17}/> إدارة الإشعارات</button>{platformSettings.allow_pwa_install && !appInstalled && <button className="install-app-btn" type="button" onClick={installApp}>＋ تثبيت التطبيق</button>}<div className="avatar">HR</div></div></header>
          {pushNotice && <div className="admin-health-note" role="status">{pushNotice}</div>}
          {notificationsOpen && <div className="notification-modal-backdrop" role="presentation" onClick={(event)=>{if(event.target===event.currentTarget)setNotificationsOpen(false)}}>
            <section className="notification-manager" role="dialog" aria-modal="true" aria-labelledby="notification-manager-title" dir="rtl">
              <header className="notification-manager-header"><div><span className="notification-kicker">مركز التحكم الموحد</span><h2 id="notification-manager-title"><BellRing size={22}/> إدارة الإشعارات والتنبيهات</h2><p>تحكم في الإشعارات التي تصلك من جميع أقسام المنصة حتى عند إغلاق الصفحة.</p></div><button type="button" className="notification-close" aria-label="إغلاق" onClick={()=>setNotificationsOpen(false)}><X size={20}/></button></header>
              <div className="notification-status-row"><span className={notificationPermission==='granted'?'notification-status-good':'notification-status-warn'}>{notificationPermission==='granted'?'إذن المتصفح مفعّل':notificationPermission==='denied'?'الإذن محظور من المتصفح':'الإذن لم يُمنح بعد'}</span><span>الأجهزة المرتبطة: {notificationDeviceCount}</span></div>
              <div className="notification-actions"><button type="button" className="primary-notification-action" disabled={notificationPrefsBusy} onClick={async()=>{await enablePushNotifications();await loadNotificationPreferences()}}><Bell size={17}/> تفعيل هذا الجهاز</button><button type="button" className="secondary-notification-action" disabled={notificationPrefsBusy||notificationDeviceCount===0} onClick={sendNotificationTest}><Send size={16}/> إرسال إشعار تجريبي</button></div>
              <div className="notification-master-toggle"><div><strong>تفعيل جميع الإشعارات</strong><small>تشغيل أو إيقاف التنبيهات الخارجية لهذا الحساب</small></div><button type="button" role="switch" aria-checked={notificationPrefs.enabled} className={notificationPrefs.enabled?'notification-switch on':'notification-switch'} disabled={notificationPrefsBusy} onClick={()=>void saveNotificationPreference('enabled',!notificationPrefs.enabled)}><span/></button></div>
              <div className="notification-preference-list">
                {([{key:'applicant_new',title:'طلبات المتقدمين الجدد',desc:'تسجيل متقدم جديد وإرسال طلب توظيف.'},{key:'exam_retake',title:'إعادة الاختبار',desc:'طلبات إعادة الاختبار وملاحظات المتقدمين.'},{key:'employee_account',title:'حسابات الموظفين',desc:'طلبات التسجيل واعتماد الحسابات الرسمية.'},{key:'leave_request',title:'طلبات الإجازات',desc:'الطلبات الجديدة المحالة لمسار الاعتماد.'},{key:'leave_decision',title:'قرارات الإجازات',desc:'الاعتماد والرفض والتحويل بين مراحل الإجازة.'},{key:'security_alert',title:'التنبيهات الأمنية',desc:'محاولات الوصول والتنبيهات الإدارية الحساسة.'},{key:'system_updates',title:'تنبيهات النظام والاختبارات',desc:'التحديثات والإشعارات التجريبية وحالة المنصة.'}] as const).map(item=><div className="notification-preference-item" key={item.key}><div><strong>{item.title}</strong><small>{item.desc}</small></div><button type="button" role="switch" aria-checked={notificationPrefs[item.key]} className={notificationPrefs[item.key]?'notification-switch on':'notification-switch'} disabled={notificationPrefsBusy||!notificationPrefs.enabled} onClick={()=>void saveNotificationPreference(item.key,!notificationPrefs[item.key])}><span/></button></div>)}
              </div>
              {notificationPrefsNotice && <div className="notification-feedback" role="status">{notificationPrefsNotice}</div>}
              <footer className="notification-manager-footer"><span>الإعدادات محفوظة لكل حساب مدير وعلى جميع جلساته.</span><button type="button" onClick={()=>setNotificationsOpen(false)}>إغلاق</button></footer>
            </section>
          </div>}
          <div className="admin-step-navigation" dir="rtl" aria-label="التنقل بين صفحات الإدارة">
            <button type="button" className="admin-step-back" onClick={goBackAdminView} disabled={adminView==='home' && adminViewHistory.length===0}>
              <ArrowRight size={18}/><span>رجوع خطوة</span>
            </button>
            <div className="admin-step-current"><span className="admin-step-dot"></span><span>{({home:'الرئيسية',buildCenter:'مركز المعالجة بالذكاء الاصطناعي',approvals:'منح الصلاحيات والاعتماد',examPreview:'معاينة اختبارات مدير المنصة',overview:'ملفات المتقدمين والاختبارات',ranking:'ترتيب المتقدمين',employees:'إدارة الموظفين',operations:'الحضور والإجازات',contracts:'العقود',cases:'الشكاوى والتحقيقات',departments:'الإدارات والأقسام',feedback:'آراء المتقدمين',audit:'سجل التدقيق والأمن',platformAccess:'إدارة صلاحيات الوصول',correspondence:'المراسلات الرقابية',settings:'إعدادات المنصة',control:'مركز الإدارة والحماية',reports:'التقارير والتحليلات',retakes:'طلبات إعادة الاختبار',leaves:'الإجازات والبدلاء',exceptions:'الاستثناءات الطارئة'} as Record<typeof adminView,string>)[adminView]}</span></div>
            <button type="button" className="admin-step-home" onClick={goHomeAdminView}><LayoutDashboard size={17}/><span>الرئيسية</span></button>
          </div>
          {adminView==='home' && <section className="admin-icon-launcher" aria-label="أقسام الإدارة">
            <div className="admin-icon-launcher-heading"><span>مركز الإدارة</span><h2>اختر القسم المطلوب</h2><p>اضغط على الأيقونة لفتح بيانات القسم وإجراءاته.</p></div>
            <div className="admin-icon-launcher-grid">
              <button type="button" title="ملفات المتقدمين" aria-label="ملفات المتقدمين" onClick={()=>{navigateAdminView('overview');window.setTimeout(()=>document.getElementById('applicants-table')?.scrollIntoView({behavior:'smooth'}),100)}}><span className="nav-icon nav-icon--applicants"><Users size={29}/></span><span className="admin-icon-label">ملفات المرشحين</span></button>
              <button type="button" title="ترتيب المتقدمين" aria-label="ترتيب المتقدمين" onClick={()=>navigateAdminView('ranking')}><span className="nav-icon nav-icon--ranking"><ClipboardList size={29}/></span><span className="admin-icon-label">المفاضلة والترتيب</span></button>
              <button type="button" title="التقارير والتحليلات" aria-label="التقارير والتحليلات" onClick={()=>{navigateAdminView('reports');setReportsMode('analytics')}}><span className="nav-icon nav-icon--reports"><BarChart3 size={29}/></span><span className="admin-icon-label">التقارير والمؤشرات</span></button>
              <button type="button" title="إدارة الموظفين" aria-label="إدارة الموظفين" onClick={()=>navigateAdminView('employees')}><span className="nav-icon nav-icon--employees"><BriefcaseBusiness size={29}/></span><span className="admin-icon-label">شؤون الموظفين</span></button>
              <button type="button" title="الحضور والإجازات" aria-label="الحضور والإجازات" onClick={()=>navigateAdminView('operations')}><span className="nav-icon nav-icon--attendance"><CalendarDays size={29}/></span><span className="admin-icon-label">الحضور والانصراف</span></button>
              <button type="button" title="الإجازات والبدلاء" aria-label="الإجازات والبدلاء" onClick={()=>navigateAdminView('leaves')}><span className="nav-icon nav-icon--leaves"><ClipboardCheck size={29}/></span><span className="admin-icon-label">الإجازات والبدلاء</span></button>
              <button type="button" title="العقود" aria-label="العقود" onClick={()=>navigateAdminView('contracts')}><span className="nav-icon nav-icon--contracts"><FileSignature size={29}/></span><span className="admin-icon-label">العقود الوظيفية</span></button>
              <button type="button" title="الشكاوى والتحقيقات" aria-label="الشكاوى والتحقيقات" onClick={()=>navigateAdminView('cases')}><span className="nav-icon nav-icon--cases"><MessageSquareWarning size={29}/></span><span className="admin-icon-label">الشكاوى والتحقيقات</span></button>
              <button type="button" title="الإدارات والأقسام" aria-label="الإدارات والأقسام" onClick={()=>navigateAdminView('departments')}><span className="nav-icon nav-icon--departments"><Building2 size={29}/></span><span className="admin-icon-label">الهيكل التنظيمي</span></button>
              <button type="button" title="سجل التدقيق والأمن" aria-label="سجل التدقيق والأمن" onClick={()=>navigateAdminView('audit')}><span className="nav-icon nav-icon--audit"><ShieldAlert size={29}/></span><span className="admin-icon-label">سجل التدقيق والرقابة</span></button>
              <button type="button" title="منح الصلاحيات والاعتماد" aria-label="منح الصلاحيات والاعتماد" onClick={()=>{setApprovalTab('employeeAccounts');navigateAdminView('approvals');void loadEmployeeAccountRequests();void loadExamExceptions();setRetakeLoading(true);void supabase!.rpc('get_admin_exam_retake_requests').then(({data,error})=>{if(error)setDashboardError(error.message);else setRetakeRows(data||[]);setRetakeLoading(false)})}}><span className="nav-icon nav-icon--security"><ShieldCheck size={29}/></span><span className="admin-icon-label">منح الصلاحيات والاعتماد</span></button>
              <button type="button" title="إدارة صلاحيات الوصول" aria-label="إدارة صلاحيات الوصول" onClick={()=>navigateAdminView('platformAccess')}><span className="nav-icon nav-icon--security"><ShieldCheck size={29}/></span><span className="admin-icon-label">إدارة صلاحيات الوصول</span></button>
              <button type="button" title="المراسلات الرقابية" aria-label="المراسلات الرقابية" onClick={()=>navigateAdminView('correspondence')}><span className="nav-icon nav-icon--security"><MessageSquareText size={29}/></span><span className="admin-icon-label">المراسلات الرقابية</span></button>

              <button type="button" title="آراء المتقدمين" aria-label="آراء المتقدمين" onClick={async()=>{navigateAdminView('feedback');setFeedbackLoading(true);const {data,error}=await supabase!.from('candidate_platform_feedback').select('id,created_at,feedback_type,experience_rating,difficulties,obstacles,useful_features,suggestions,additional_notes,specialty_label').order('created_at',{ascending:false}).limit(500);if(error)setDashboardError('تعذر تحميل آراء المتقدمين: '+error.message);else{setFeedbackRows(data||[]);setDashboardError('')}setFeedbackLoading(false)}}><span className="nav-icon nav-icon--feedback"><MessageSquareText size={29}/></span><span className="admin-icon-label">تقييمات المتقدمين</span></button>
              <button type="button" title="مركز المعالجة بالذكاء الاصطناعي" aria-label="مركز المعالجة بالذكاء الاصطناعي" onClick={()=>navigateAdminView('buildCenter')}><span className="nav-icon nav-icon--security"><Activity size={29}/></span><span className="admin-icon-label">مركز المعالجة بالذكاء الاصطناعي</span></button>
              <button type="button" title="إعدادات المنصة" aria-label="إعدادات المنصة" onClick={()=>navigateAdminView('settings')}><span className="nav-icon nav-icon--settings"><SlidersHorizontal size={29}/></span><span className="admin-icon-label">إعدادات النظام</span></button>
              <button type="button" title="مركز الإدارة والحماية" aria-label="مركز الإدارة والحماية" onClick={()=>navigateAdminView('control')}><span className="nav-icon nav-icon--security"><ShieldCheck size={29}/></span><span className="admin-icon-label">الصلاحيات والحماية</span></button>
              <button type="button" title="الاختبارات والإحصائيات" aria-label="الاختبارات والإحصائيات" onClick={()=>{navigateAdminView('overview');window.setTimeout(()=>document.getElementById('stats-grid')?.scrollIntoView({behavior:'smooth'}),100)}}><span className="nav-icon nav-icon--stats"><Activity size={29}/></span><span className="admin-icon-label">مؤشرات الاختبارات</span></button>
              <button type="button" title="نماذج الاختبارات" aria-label="نماذج الاختبارات" onClick={()=>{navigateAdminView('overview');window.setTimeout(()=>document.getElementById('question-bank')?.scrollIntoView({behavior:'smooth'}),100)}}><span className="nav-icon nav-icon--models"><Layers3 size={29}/></span><span className="admin-icon-label">بنك نماذج الاختبارات</span></button>
            </div>
          </section>}
          {adminView==='overview' && <>
          <section className="table-card hr-notifications" aria-live="polite">
            <div className="table-title"><div><h2>إشعارات الاختبارات والطلبات الجديدة</h2><p>تتحدث تلقائياً عند تسليم اختبار أو وصول مستند جديد، وتبقى تفاصيل كل متقدم داخل ملفه.</p></div><span className="admin-live-status">تحديث تلقائي كل 15 ثانية</span></div>
            {liveNotice && <div className="admin-health-note">{liveNotice}<button type="button" className="secondary-btn" onClick={()=>setLiveNotice('')}>إخفاء</button></div>}
            {adminApplicants.flatMap((person:any)=>(person.attempts||[]).filter((attempt:any)=>attempt.submitted_at).map((attempt:any)=>({...attempt,applicant_name:person.full_name,applicant_id:person.id,job_title:person.job_title,documents:person.documents||[]})))
              .sort((a:any,b:any)=>new Date(b.submitted_at).getTime()-new Date(a.submitted_at).getTime()).slice(0,8).length
              ? <div className="hr-notification-list">{adminApplicants.flatMap((person:any)=>(person.attempts||[]).filter((attempt:any)=>attempt.submitted_at).map((attempt:any)=>({...attempt,applicant_name:person.full_name,applicant_id:person.id,job_title:person.job_title,documents:person.documents||[]})))
                .sort((a:any,b:any)=>new Date(b.submitted_at).getTime()-new Date(a.submitted_at).getTime()).slice(0,8).map((attempt:any)=>{
                  const answered=(attempt.responses||[]).filter((answer:any)=>answer.id&&answer.answer!==null&&answer.answer!=='').length
                  const total=(attempt.responses||[]).length
                  const rankedIndex=rankedApplicants.findIndex((candidate:any)=>candidate.id===attempt.applicant_id)
                  return <article key={attempt.id}>
                    <div><b>{attempt.applicant_name}</b><small>{attempt.job_title||'وظيفة غير محددة'} · {new Date(attempt.submitted_at).toLocaleString('ar')}</small></div>
                    <strong>{attempt.total_score??0} / {attempt.total_points??100}</strong>
                    <span>{answered} من {total} إجابة</span>
                    <span>{attempt.status==='pending_manual_review'?'بانتظار التصحيح':rankedIndex>=0?'الترتيب '+(rankedIndex+1):'تم التسليم'}</span>
                    <button type="button" className="secondary-btn" onClick={()=>{setSelectedApplicantId(attempt.applicant_id);setSelectedAttemptId(attempt.id);navigateAdminView('overview')}}>فتح الملف والنتيجة</button>
                  </article>
                })}</div>
              : <p className="empty-answer">لا توجد اختبارات مسلّمة حتى الآن. ستظهر هنا فور تسليم المتقدم للاختبار.</p>}
          </section>
          </>}
          {adminView==='reports' && <section className="ranking-workspace employee-workspace reports-workspace">
            <div className="ranking-heading"><div><span className="eyebrow">مركز التقارير والرقابة</span><h2>التقارير والتحليلات الإدارية</h2><p>تقارير إجمالية وشرطية وفردية مبنية على السجلات المحملة من قاعدة البيانات.</p></div><button className="secondary-btn" type="button" onClick={async()=>{setDashboardLoading(true);const {data,error}=await supabase!.rpc('get_admin_dashboard_data');if(error)setDashboardError(error.message);else{setDashboardData(data);setDashboardError('تم تحديث بيانات التقارير.')}setDashboardLoading(false)}} disabled={dashboardLoading}><RefreshCw size={16}/> تحديث البيانات</button></div>
            <div className="reports-mode-tabs">
              <button type="button" className={reportsMode==='analytics'?'active':''} onClick={()=>setReportsMode('analytics')}><BarChart3 size={17}/> تقارير تحليلية</button>
              <button type="button" className={reportsMode==='conditional'?'active':''} onClick={()=>setReportsMode('conditional')}><Filter size={17}/> تقارير شرطية</button>
              <button type="button" className={reportsMode==='individual'?'active':''} onClick={()=>setReportsMode('individual')}><UserRound size={17}/> تقارير فردية</button>
            </div>
            {reportsMode==='analytics' && <div className="reports-panel">
              <div className="reports-kpi-grid">
                <article><small>إجمالي المتقدمين</small><strong>{adminApplicants.length}</strong></article>
                <article><small>اختبارات مسلّمة</small><strong>{adminApplicants.reduce((n:number,p:any)=>n+(p.attempts||[]).filter((a:any)=>!!a.submitted_at).length,0)}</strong></article>
                <article><small>مرشحون للتوظيف</small><strong>{adminApplicants.filter((p:any)=>p.hiring_status==='shortlisted'||p.hiring_status==='hired').length}</strong></article>
                <article><small>متوسط درجات الاختبارات</small><strong>{(()=>{const a=adminApplicants.flatMap((p:any)=>(p.attempts||[]).filter((x:any)=>x.submitted_at&&Number(x.total_points)>0));return a.length?(a.reduce((n:number,x:any)=>n+Number(x.total_score||0)/Number(x.total_points)*100,0)/a.length).toFixed(1)+'%':'—'})()}</strong></article>
              </div>
              <div className="reports-section-head"><h3>تحليل المتقدمين حسب التخصص الوظيفي</h3><button type="button" className="secondary-btn" onClick={()=>openPrintDocument(buildApplicantsReport('التقرير التحليلي للمتقدمين',adminApplicants))}><Printer size={16}/> طباعة التقرير</button></div>
              <div className="table-scroll"><table><thead><tr><th>التخصص / الوظيفة</th><th>عدد المتقدمين</th><th>اختبارات مسلّمة</th><th>مرشحون</th><th>مرفوضون</th><th>متوسط الدرجة</th></tr></thead><tbody>{Object.entries(adminApplicants.reduce((acc:any,p:any)=>{const k=p.job_title||'غير محدد';(acc[k] ||= []).push(p);return acc},{})).map(([job,people]:any)=><tr key={job}><td>{job}</td><td>{people.length}</td><td>{people.reduce((n:number,p:any)=>n+(p.attempts||[]).filter((a:any)=>a.submitted_at).length,0)}</td><td>{people.filter((p:any)=>p.hiring_status==='shortlisted'||p.hiring_status==='hired').length}</td><td>{people.filter((p:any)=>p.hiring_status==='rejected').length}</td><td>{(()=>{const a=people.flatMap((p:any)=>(p.attempts||[]).filter((x:any)=>x.submitted_at&&Number(x.total_points)>0));return a.length?(a.reduce((n:number,x:any)=>n+Number(x.total_score||0)/Number(x.total_points)*100,0)/a.length).toFixed(1)+'%':'—'})()}</td></tr>)}</tbody></table></div>
              <div className="reports-section-head"><h3>توزيع قرارات التوظيف</h3></div>
              <div className="reports-status-grid">{Object.entries(hiringStatusLabels).map(([key,label])=><article key={key}><span>{label}</span><b>{adminApplicants.filter((p:any)=>(p.hiring_status||'new')===key).length}</b></article>)}</div>
            </div>}
            {reportsMode==='conditional' && <div className="reports-panel">
              <div className="reports-filter-grid">
                <label>التخصص الوظيفي<select value={reportJobFilter} onChange={e=>setReportJobFilter(e.target.value)}><option value="all">جميع التخصصات</option>{[...new Set(adminApplicants.map((p:any)=>p.job_title).filter(Boolean))].map((j:any)=><option key={j} value={j}>{j}</option>)}</select></label>
                <label>حالة الاختبار<select value={reportStatusFilter} onChange={e=>setReportStatusFilter(e.target.value)}><option value="all">كل الحالات</option><option value="completed">مكتمل</option><option value="pending_manual_review">بانتظار التصحيح</option><option value="in_progress">قيد الاختبار</option><option value="not_started">لم يبدأ</option></select></label>
                <label>أقل نسبة مئوية<input type="number" min="0" max="100" value={reportMinScore} onChange={e=>setReportMinScore(e.target.value)} placeholder="0"/></label>
                <label>أعلى نسبة مئوية<input type="number" min="0" max="100" value={reportMaxScore} onChange={e=>setReportMaxScore(e.target.value)} placeholder="100"/></label>
                <label>من تاريخ التسجيل<input type="date" value={reportFromDate} onChange={e=>setReportFromDate(e.target.value)}/></label>
                <label>إلى تاريخ التسجيل<input type="date" value={reportToDate} onChange={e=>setReportToDate(e.target.value)}/></label>
              </div>
              {(()=>{const filtered=adminApplicants.filter((p:any)=>{const latest=(p.attempts||[]).find((a:any)=>a.submitted_at)|| (p.attempts||[])[0];const score=latest&&Number(latest.total_points)>0?Number(latest.total_score||0)/Number(latest.total_points)*100:null;const date=String(p.created_at||'').slice(0,10);return (reportJobFilter==='all'||p.job_title===reportJobFilter)&&(reportStatusFilter==='all'||(p.attempt_status||'not_started')===reportStatusFilter)&&(reportMinScore===''||(score!==null&&score>=Number(reportMinScore)))&&(reportMaxScore===''||(score!==null&&score<=Number(reportMaxScore)))&&(!reportFromDate||date>=reportFromDate)&&(!reportToDate||date<=reportToDate)});return <><div className="reports-section-head"><h3>نتائج الشروط المحددة: {filtered.length} متقدم</h3><div><button type="button" className="secondary-btn" onClick={()=>openPrintDocument(buildApplicantsReport('التقرير الشرطي للمتقدمين',filtered))}><Printer size={16}/> طباعة</button> <button type="button" className="secondary-btn" onClick={()=>{const rows=[['الاسم','الوظيفة','الدرجة','النسبة','حالة الاختبار','قرار التوظيف','تاريخ التسجيل'],...filtered.map((p:any)=>{const a=(p.attempts||[]).find((x:any)=>x.submitted_at)||(p.attempts||[])[0];const pct=a&&Number(a.total_points)>0?(Number(a.total_score||0)/Number(a.total_points)*100).toFixed(2)+'%':'';return [p.full_name,p.job_title,a?.total_score,a?.total_points?Number(a.total_points):'',pct,p.attempt_status,p.hiring_status,p.created_at]})];const csv='\ufeff'+rows.map(r=>r.map((v:any)=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');const u=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=u;a.download='conditional-applicant-report.csv';a.click();URL.revokeObjectURL(u)}}><FileSpreadsheet size={16}/> Excel / CSV</button></div></div><div className="table-scroll"><table><thead><tr><th>المتقدم</th><th>الوظيفة</th><th>النتيجة</th><th>الحالة</th><th>قرار التوظيف</th><th>التسجيل</th></tr></thead><tbody>{filtered.map((p:any)=><tr key={p.id}><td>{p.full_name}</td><td>{p.job_title||'—'}</td><td>{p.total_score??'—'} / {p.total_points??'—'}</td><td>{p.attempt_status||'لم يبدأ'}</td><td>{hiringStatusLabels[p.hiring_status]||'جديد'}</td><td>{p.created_at?new Date(p.created_at).toLocaleDateString('ar'):'—'}</td></tr>)}</tbody></table></div></>})()}
            </div>}
            {reportsMode==='individual' && <div className="reports-panel">
              <label className="report-individual-select">اختر المتقدم لعرض تقريره الفردي<select value={reportApplicantId} onChange={e=>setReportApplicantId(e.target.value)}><option value="">اختر متقدماً...</option>{adminApplicants.map((p:any)=><option key={p.id} value={p.id}>{p.full_name} — {p.job_title||'بدون تخصص'}</option>)}</select></label>
              {(()=>{const p=adminApplicants.find((x:any)=>x.id===reportApplicantId);if(!p)return <p className="empty-answer">حدد متقدماً لعرض بياناته ونتائج اختباراته.</p>;const a=(p.attempts||[]).find((x:any)=>x.submitted_at)||(p.attempts||[])[0];return <><div className="reports-individual-card"><div><span>اسم المتقدم</span><b>{p.full_name}</b></div><div><span>التخصص</span><b>{p.job_title||'—'}</b></div><div><span>رقم الملف</span><b>{p.id}</b></div><div><span>رقم الجوال</span><b>{p.phone||'—'}</b></div><div><span>المؤهل</span><b>{p.qualification||'—'}</b></div><div><span>سنوات الخبرة</span><b>{p.experience_years||'—'}</b></div><div><span>حالة الاختبار</span><b>{a?.status||'لم يبدأ'}</b></div><div><span>قرار التوظيف</span><b>{hiringStatusLabels[p.hiring_status]||'جديد'}</b></div></div><div className="reports-individual-actions"><button type="button" className="primary-btn" onClick={()=>openPrintDocument(buildIndividualApplicantReport(p))}><Printer size={16}/> طباعة التقرير الفردي</button><button type="button" className="secondary-btn" onClick={()=>{setSelectedApplicantId(p.id);setSelectedAttemptId(a?.id||'');navigateAdminView('overview');window.setTimeout(()=>document.getElementById('selected-applicant-file')?.scrollIntoView({behavior:'smooth'}),100)}}>فتح الملف الكامل</button></div></>})()}
            </div>}
          </section>}
          {adminView==='examPreview' && <section className="ranking-workspace employee-workspace" aria-label="معاينة اختبارات مدير المنصة">
            <div className="ranking-heading"><div><span className="eyebrow">وصول إداري محمي · Admin Exam Preview</span><h2>معاينة الاختبارات لجميع التخصصات</h2><p>اختر أي نموذج لمراجعته وتجربة تسلسل الأسئلة والخيارات كما يظهر للمتقدم. هذه بيئة معاينة للقراءة والتجربة فقط؛ لا تُنشئ محاولة ولا تحفظ إجابات في سجل المتقدمين.</p></div><button type="button" className="secondary-btn" onClick={()=>navigateAdminView('approvals')}><ArrowRight size={16}/> العودة إلى منح الصلاحيات</button></div>
            <div className="platform-settings-card" style={{marginBottom:18}}>
              <label style={{display:'block',fontWeight:700,marginBottom:8}}>التخصص / نموذج الاختبار</label>
              <select value={previewModelId} onChange={e=>{setPreviewModelId(e.target.value);setPreviewQuestionIndex(0);setPreviewAnswers({});setPreviewShowAnswer(false);setPreviewStarted(false);setPreviewComplete(false)}} style={{width:'100%',minHeight:48,padding:10,borderRadius:10,border:'1px solid #cbd5ce',background:'#fff'}}>
                <option value="">اختر نموذجاً من بنك الاختبارات الكامل</option>
                {questionBank.map((model:any)=><option key={model.test_id} value={model.test_id}>{model.variant_group||'تخصص غير محدد'} — {model.title} ({model.questions?.length||0} سؤال){model.pause_until && new Date(model.pause_until)>new Date()?' · موقوف مؤقتاً':''}</option>)}
              </select>
              {questionBankLoading && <p className="empty-answer">جارٍ تحميل بنك الاختبارات...</p>}
              {questionBankError && <p className="setup-note" role="alert">{questionBankError}</p>}
              {!questionBankLoading && !questionBank.length && <p className="setup-note">لم تصل نماذج الاختبارات. حدّث الصفحة أو أعد تحميل بنك الأسئلة من لوحة الإدارة.</p>}
              {selectedPreviewModel && <div style={{display:'flex',gap:10,flexWrap:'wrap',marginTop:14}}>
                <span className="admin-live-status">{selectedPreviewQuestions.length} سؤال</span>
                <span className="admin-live-status">مخصص سابقاً لـ {selectedPreviewModel.assigned_applicants??0} متقدم</span>
                <span className="admin-live-status">{selectedPreviewQuestions.filter((q:any)=>q.is_active).length} سؤال نشط</span>
                {selectedPreviewModel.pause_until && new Date(selectedPreviewModel.pause_until)>new Date() && <span className="admin-live-status" style={{background:'#fff1ed',color:'#9b2c20'}}>موقوف حتى {new Date(selectedPreviewModel.pause_until).toLocaleString('ar')}</span>}
              </div>}
            </div>
            {selectedPreviewModel && !previewStarted && <div className="platform-settings-card">
              <h3>{selectedPreviewModel.title}</h3>
              <p>ابدأ المعاينة لمشاهدة واجهة السؤال والخيارات والتنقل المتتابع. لن يتم إرسال أو حفظ أي إجابة.</p>
              <button type="button" className="primary-btn" disabled={!selectedPreviewQuestions.length} onClick={()=>{setPreviewQuestionIndex(0);setPreviewAnswers({});setPreviewShowAnswer(false);setPreviewComplete(false);setPreviewStarted(true)}}><FileText size={17}/> بدء المعاينة</button>
            </div>}
            {selectedPreviewModel && previewStarted && !previewComplete && selectedPreviewQuestion && <div className="platform-settings-card">
              <div style={{display:'flex',justifyContent:'space-between',gap:12,flexWrap:'wrap',marginBottom:16}}>
                <b>السؤال {previewQuestionIndex+1} من {selectedPreviewQuestions.length}</b>
                <span>{selectedPreviewQuestion.points??0} درجة · {selectedPreviewQuestion.requires_manual_grading?'إجابة مقالية / تصحيح يدوي':'سؤال موضوعي'}</span>
              </div>
              <div style={{height:8,background:'#e5ebe7',borderRadius:20,overflow:'hidden',marginBottom:18}}><div style={{height:'100%',width:((previewQuestionIndex+1)/selectedPreviewQuestions.length*100)+'%',background:'#2e7650'}}/></div>
              <h3 style={{lineHeight:1.9}}>{displayText(selectedPreviewQuestion.question_text)}</h3>
              {Array.isArray(selectedPreviewQuestion.options) && <div style={{display:'grid',gap:9,marginTop:16}}>
                {selectedPreviewQuestion.options.map((option:any,index:number)=>{const label=displayText(option);return <button key={index} type="button" onClick={()=>setPreviewAnswers(old=>({...old,[selectedPreviewQuestion.id]:label}))} style={{textAlign:'right',padding:13,borderRadius:10,border:previewAnswers[selectedPreviewQuestion.id]===label?'2px solid #26734d':'1px solid #d5ddd8',background:previewAnswers[selectedPreviewQuestion.id]===label?'#edf7f0':'#fff',cursor:'pointer'}}><b style={{marginLeft:8}}>{String.fromCharCode(1571+index)}.</b>{label}</button>})}
              </div>}
              {(!Array.isArray(selectedPreviewQuestion.options)||selectedPreviewQuestion.requires_manual_grading) && <label style={{display:'block',marginTop:16}}>إجابة تجريبية<textarea rows={4} value={previewAnswers[selectedPreviewQuestion.id]||''} onChange={e=>setPreviewAnswers(old=>({...old,[selectedPreviewQuestion.id]:e.target.value}))} placeholder="اكتب إجابة تجريبية كما يفعل المتقدم..." /></label>}
              <div style={{display:'flex',gap:10,flexWrap:'wrap',marginTop:18}}>
                <button type="button" className="secondary-btn" onClick={()=>setPreviewShowAnswer(v=>!v)}>{previewShowAnswer?'إخفاء الإجابة النموذجية':'مراجعة الإجابة النموذجية'}</button>
                <button type="button" className="primary-btn" onClick={()=>{setPreviewShowAnswer(false);if(previewQuestionIndex+1>=selectedPreviewQuestions.length)setPreviewComplete(true);else setPreviewQuestionIndex(i=>i+1)}}>{previewQuestionIndex+1>=selectedPreviewQuestions.length?'إنهاء المعاينة':'السؤال التالي'} <ArrowLeft size={17}/></button>
              </div>
              {previewShowAnswer && <div style={{marginTop:16,padding:14,borderRadius:10,background:'#f5f7f5',border:'1px solid #d8e0da'}}><b>الإجابة النموذجية:</b><p>{displayText(selectedPreviewQuestion.correct_answer)}</p>{selectedPreviewQuestion.grading_rubric&&<><b>معايير التصحيح:</b><p>{displayText(selectedPreviewQuestion.grading_rubric)}</p></>}</div>}
              <p className="empty-answer" style={{marginTop:14}}>المعاينة لا تستخدم مؤقت المتقدم الحقيقي ولا تغيّر محاولة أو نتيجة قائمة.</p>
            </div>}
            {selectedPreviewModel && previewComplete && <div className="platform-settings-card"><h3>انتهت معاينة النموذج</h3><p>تم استعراض {selectedPreviewQuestions.length} سؤالاً. لم يتم إنشاء محاولة اختبار أو تسجيل نتيجة.</p><div style={{display:'flex',gap:10,flexWrap:'wrap'}}><button type="button" className="primary-btn" onClick={()=>{setPreviewQuestionIndex(0);setPreviewAnswers({});setPreviewShowAnswer(false);setPreviewComplete(false)}}>إعادة المعاينة</button><button type="button" className="secondary-btn" onClick={()=>{setPreviewStarted(false);setPreviewComplete(false);setPreviewAnswers({})}}>اختيار نموذج آخر</button></div></div>}
          </section>}
            {adminView==='examPreview' && selectedPreviewModel && <section className="platform-settings-card" style={{marginTop:18}}>
              <div className="ranking-heading"><div><span className="eyebrow">مراجعة واعتماد الجودة</span><h3>تقييم النموذج ورفع ملاحظات التعديل</h3><p>سجّل ملاحظتك بعد فحص الأسئلة وتجربة النموذج. يمكن إرسال التوصية للإدارة مع إيقاف النموذج مؤقتاً لمنع تخصيصه لمتقدمين جدد.</p></div></div>
              {modelReviewNotice && <p role="status" className="setup-note">{modelReviewNotice}</p>}
              <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(210px,1fr))',gap:12}}>
                <label>نطاق المراجعة<select value={modelReviewScope} onChange={e=>setModelReviewScope(e.target.value)}><option value="model">تقييم النموذج كاملاً</option><option value="question">سؤال محدد</option><option value="candidate_experience">تجربة المتقدم والصعوبات</option></select></label>
                {modelReviewScope==='question' && <label>السؤال<select value={previewQuestionIndex} onChange={e=>setPreviewQuestionIndex(Number(e.target.value))}>{selectedPreviewQuestions.map((q:any,i:number)=><option key={q.id} value={i}>السؤال {i+1}: {displayText(q.question_text).slice(0,90)}</option>)}</select></label>}
                <label>التقييم<select value={modelReviewRating} onChange={e=>setModelReviewRating(e.target.value)}><option value="">بدون تقييم رقمي</option><option value="1">1 - ضعيف جداً</option><option value="2">2 - ضعيف</option><option value="3">3 - متوسط</option><option value="4">4 - جيد</option><option value="5">5 - ممتاز</option></select></label>
                <label>الإجراء المطلوب<select value={modelReviewAction} onChange={e=>setModelReviewAction(e.target.value)}><option value="note">رفع ملاحظة للتعديل دون إيقاف</option><option value="pause">إيقاف النموذج مؤقتاً لحين التعديل</option><option value="resume">إعادة تفعيل النموذج بعد المراجعة</option></select></label>
              </div>
              {modelReviewAction==='pause' && <label style={{display:'block',marginTop:12}}>مدة الإيقاف المؤقت<select value={modelPauseDays} onChange={e=>setModelPauseDays(e.target.value)}><option value="1">يوم واحد</option><option value="3">3 أيام</option><option value="7">7 أيام</option><option value="14">14 يوماً</option><option value="30">30 يوماً</option><option value="60">60 يوماً</option><option value="90">90 يوماً</option></select><small style={{display:'block',marginTop:5}}>لن تُخصص روابط جديدة لهذا النموذج خلال فترة الإيقاف. المحاولات التي بدأت قبل الإيقاف لا تتأثر.</small></label>}
              <label style={{display:'block',marginTop:12}}>ملاحظات التقييم (إلزامي)<textarea rows={4} maxLength={5000} value={modelReviewNote} onChange={e=>setModelReviewNote(e.target.value)} placeholder="مثال: السؤال غير واضح، مستوى الصعوبة لا يتناسب مع المؤهل، خياران صحيحان، زمن الإجابة غير كافٍ، أو خلل في ترتيب الأسئلة..." /></label>
              <label style={{display:'block',marginTop:12}}>التعديل المقترح للإدارة<textarea rows={3} maxLength={5000} value={modelSuggestedChange} onChange={e=>setModelSuggestedChange(e.target.value)} placeholder="اكتب الصياغة أو الإجراء المقترح للتعديل..." /></label>
              <div style={{display:'flex',gap:10,flexWrap:'wrap',marginTop:14}}>
                <button type="button" className="primary-btn" disabled={modelReviewBusy||modelReviewNote.trim().length<5} onClick={async()=>{
                  if(!supabase||!selectedPreviewModel)return
                  setModelReviewBusy(true);setModelReviewNotice('')
                  const pauseUntil=modelReviewAction==='pause'?new Date(Date.now()+Number(modelPauseDays)*86400000).toISOString():null
                  const {error}=await supabase.rpc('submit_admin_exam_model_review',{
                    p_test_id:selectedPreviewModel.test_id,
                    p_review_scope:modelReviewScope,
                    p_question_id:modelReviewScope==='question'?selectedPreviewQuestion?.id||null:null,
                    p_rating:modelReviewRating?Number(modelReviewRating):null,
                    p_note:modelReviewNote.trim(),
                    p_suggested_change:modelSuggestedChange.trim()||null,
                    p_action_taken:modelReviewAction,
                    p_pause_until:pauseUntil
                  })
                  if(error)setModelReviewNotice('لم يتم حفظ الملاحظة: '+error.message)
                  else {
                    setModelReviewNotice(modelReviewAction==='pause'?'تم رفع الملاحظة وإيقاف النموذج مؤقتاً.':modelReviewAction==='resume'?'تم تسجيل المراجعة وإعادة تفعيل النموذج.':'تم رفع الملاحظة إلى سجل مراجعات الإدارة.')
                    setModelReviewNote('');setModelSuggestedChange('')
                    const refreshed=await supabase.rpc('get_admin_question_bank')
                    if(!refreshed.error)setQuestionBank(refreshed.data||[])
                    const history=await supabase.from('admin_exam_model_reviews').select('id,created_at,review_scope,rating,note,suggested_change,action_taken,pause_until,status,question_id').eq('test_id',selectedPreviewModel.test_id).order('created_at',{ascending:false}).limit(100)
                    if(!history.error)setModelReviewRows(history.data||[])
                  }
                  setModelReviewBusy(false)
                }}>{modelReviewBusy?'جارٍ رفع الملاحظة...':modelReviewAction==='pause'?'رفع الملاحظة وإيقاف النموذج':modelReviewAction==='resume'?'اعتماد المراجعة وإعادة التفعيل':'رفع الملاحظات للإدارة'}</button>
              </div>
            </section>}
            {selectedPreviewModel && <section className="platform-settings-card" style={{marginTop:18}}>
              <h3>سجل ملاحظات الإدارة لهذا النموذج</h3>
              {!modelReviewRows.length?<p className="empty-answer">لا توجد ملاحظات مسجلة لهذا النموذج حتى الآن.</p>:<div className="candidate-feedback-admin-list">{modelReviewRows.map((r:any)=><article key={r.id}>
                <header><b>{r.review_scope==='question'?'ملاحظة على سؤال':r.review_scope==='candidate_experience'?'ملاحظة تجربة المتقدم':'تقييم النموذج'} · {r.rating?'التقييم '+r.rating+'/5':'بدون تقييم رقمي'}</b><small>{new Date(r.created_at).toLocaleString('ar')}</small></header>
                <p>{r.note}</p>{r.suggested_change&&<p><b>التعديل المقترح:</b> {r.suggested_change}</p>}
                <small>{r.action_taken==='pause'?'إيقاف مؤقت حتى '+new Date(r.pause_until).toLocaleString('ar'):r.action_taken==='resume'?'إعادة تفعيل النموذج':'ملاحظة للتعديل'}</small>
              </article>)}</div>}
            </section>}
          {adminView==='buildCenter' && <BuildCenter />}
          {adminView==='platformAccess' && <PlatformAccess />}
          {adminView==='correspondence' && <PlatformCorrespondenceAdmin />}
          {adminView==='settings' && <section className="ranking-workspace employee-workspace platform-settings-workspace">
            <div className="platform-settings-topbar">
              <div><span className="eyebrow">مركز التحكم الرئيسي</span><h2>إعدادات المنصة والتطبيق</h2><p>تحكم مبسط ومنظم. عدّل ما تحتاجه فقط، واترك الثوابت التقنية المحمية كما هي.</p></div>
              <div className="platform-settings-top-actions">
                <span className={JSON.stringify(platformSettings)!==JSON.stringify(platformSettingsSaved)?'settings-dirty':'settings-clean'}>{JSON.stringify(platformSettings)!==JSON.stringify(platformSettingsSaved)?'توجد تغييرات غير محفوظة':'جميع التغييرات محفوظة'}</span>
                <button className="secondary-btn" type="button" onClick={()=>{if(JSON.stringify(platformSettings)!==JSON.stringify(platformSettingsSaved)&&!window.confirm('سيتم إلغاء التعديلات غير المحفوظة. هل تريد المتابعة؟'))return;setPlatformSettings({...platformSettingsSaved});setPlatformSettingsNotice('تم التراجع عن التغييرات غير المحفوظة.')}} disabled={platformSettingsBusy||JSON.stringify(platformSettings)===JSON.stringify(platformSettingsSaved)}>تراجع عن التغييرات</button>
                <button className="secondary-btn" type="button" onClick={()=>{if(JSON.stringify(platformSettings)!==JSON.stringify(platformSettingsSaved)&&!window.confirm('سيتم استبدال التعديلات الحالية بآخر إعدادات محفوظة. هل تريد المتابعة؟'))return;setPlatformSettingsNotice('');void loadPlatformSettings()}} disabled={platformSettingsBusy}>إعادة تحميل</button>
              </div>
            </div>
            <div className="platform-settings-status-grid">
              <article><span>حالة استقبال الطلبات</span><strong className={platformSettings.registration_open&&!platformSettings.maintenance_mode?'is-enabled':'is-disabled'}>{platformSettings.maintenance_mode?'وضع الصيانة':platformSettings.registration_open?'مفتوح':'مغلق'}</strong></article>
              <article><span>إمكانية تثبيت التطبيق</span><strong>{platformSettings.allow_pwa_install?'مفعّلة':'متوقفة'}</strong></article>
              <article><span>حالة التطبيق على جهازك</span><strong>{appInstalled?'مثبت كتطبيق':'يعمل عبر المتصفح'}</strong></article>
              <article><span>صلاحية إشعارات المتصفح</span><strong>{typeof Notification!=='undefined'?({granted:'مسموح',denied:'محظور',default:'بانتظار الإذن'}[Notification.permission]||'غير معروف'):'غير مدعوم'}</strong></article>
            </div>
            {platformSettingsNotice && <p className="admin-health-note" role="status">{platformSettingsNotice}</p>}
            {!platformSettingsReady && <p className="empty-answer">جارٍ تحميل الإعدادات...</p>}
            <div className="platform-settings-layout">
              <nav className="platform-settings-tabs" aria-label="أقسام إعدادات المنصة">
                <button type="button" className={settingsSection==='identity'?'active':''} onClick={()=>setSettingsSection('identity')}><UserRound size={17}/><span><b>هوية الشركة</b><small>الاسم وبيانات التواصل</small></span></button>
                <button type="button" className={settingsSection==='recruitment'?'active':''} onClick={()=>setSettingsSection('recruitment')}><Users size={17}/><span><b>التوظيف والتسجيل</b><small>فتح التسجيل والإعلانات</small></span></button>
                <button type="button" className={settingsSection==='exam'?'active':''} onClick={()=>setSettingsSection('exam')}><FileText size={17}/><span><b>إعدادات الاختبارات</b><small>المدة الافتراضية</small></span></button>
                <button type="button" className={settingsSection==='application'?'active':''} onClick={()=>setSettingsSection('application')}><Settings2 size={17}/><span><b>التطبيق والإشعارات</b><small>التثبيت وتنبيهات المدير</small></span></button>
                <button type="button" className={settingsSection==='constants'?'active':''} onClick={()=>setSettingsSection('constants')}><ShieldCheck size={17}/><span><b>الثوابت المحمية</b><small>معلومات تقنية للعرض فقط</small></span></button>
              </nav>
              <div className="platform-settings-content">
                {settingsSection==='identity'&&<section className="platform-settings-card">
                  <div className="platform-settings-card-heading"><img className="company-logo settings-company-logo" src={COMPANY_LOGO_DATA_URI} alt="شعار الشركة الحالي"/><div><h3>هوية الشركة والمنصة</h3><p>الشعار الرسمي المعتمد والبيانات التي تظهر للمتقدمين وفي واجهات المنصة.</p></div></div>
                  <div className="platform-settings-fields">
                    <label>اسم الشركة<input value={platformSettings.company_name} onChange={e=>setPlatformSettings({...platformSettings,company_name:e.target.value})} required /></label>
                    <label>اسم المنصة<input value={platformSettings.platform_title} onChange={e=>setPlatformSettings({...platformSettings,platform_title:e.target.value})} required /></label>
                    <label>رقم التواصل<input value={platformSettings.support_phone} onChange={e=>setPlatformSettings({...platformSettings,support_phone:e.target.value})} inputMode="tel" /></label>
                    <label>بريد الدعم<input type="email" value={platformSettings.support_email} onChange={e=>setPlatformSettings({...platformSettings,support_email:e.target.value})} /></label>
                  </div>
                </section>}
                {settingsSection==='recruitment'&&<section className="platform-settings-card">
                  <div className="platform-settings-card-heading"><span><Users size={18}/></span><div><h3>التحكم في التوظيف والتسجيل</h3><p>هذه الخيارات تؤثر مباشرة في نموذج التقديم العام.</p></div></div>
                  <div className="platform-settings-switches">
                    <label><span><b>استقبال طلبات التوظيف</b><small>عند الإيقاف لن يستطيع المتقدم الجديد إرسال طلب.</small></span><input type="checkbox" checked={platformSettings.registration_open} onChange={e=>setPlatformSettings({...platformSettings,registration_open:e.target.checked})}/></label>
                    <label><span><b>وضع الصيانة</b><small>إيقاف واجهة التسجيل مؤقتاً وعرض تنبيه الصيانة.</small></span><input type="checkbox" checked={platformSettings.maintenance_mode} onChange={e=>setPlatformSettings({...platformSettings,maintenance_mode:e.target.checked})}/></label>
                  </div>
                  <label className="platform-settings-wide">إعلان أو تنبيه للمتقدمين<textarea rows={4} value={platformSettings.announcement} onChange={e=>setPlatformSettings({...platformSettings,announcement:e.target.value})} placeholder="اكتب الإعلان الذي سيظهر أعلى نموذج التقديم..." /></label>
                </section>}
                {settingsSection==='exam'&&<section className="platform-settings-card">
                  <div className="platform-settings-card-heading"><span><Clock3 size={18}/></span><div><h3>الإعدادات الافتراضية للاختبارات</h3><p>قيمة افتراضية تستخدم عندما لا يحدد نموذج الاختبار مدة خاصة به.</p></div></div>
                  <div className="platform-settings-fields single-field">
                    <label>مدة الاختبار بالدقائق<input type="number" min="5" max="300" value={platformSettings.default_exam_duration_minutes} onChange={e=>setPlatformSettings({...platformSettings,default_exam_duration_minutes:Math.max(5,Math.min(300,Number(e.target.value)||5))})}/><small className="settings-field-help">الحد الأدنى 5 دقائق، والحد الأعلى 300 دقيقة.</small></label>
                  </div>
                </section>}
                {settingsSection==='application'&&<section className="platform-settings-card">
                  <div className="platform-settings-card-heading"><span><Settings2 size={18}/></span><div><h3>إعدادات التطبيق والإشعارات</h3><p>إدارة ظهور خيار تثبيت التطبيق وربط جهاز المدير بالتنبيهات.</p></div></div>
                  <div className="platform-settings-switches">
                    <label><span><b>السماح بإظهار تثبيت التطبيق</b><small>إظهار خيار تثبيت المنصة على الأجهزة والمتصفحات المدعومة.</small></span><input type="checkbox" checked={platformSettings.allow_pwa_install} onChange={e=>setPlatformSettings({...platformSettings,allow_pwa_install:e.target.checked})}/></label>
                    <label><span><b>تفعيل خيار إشعارات المدير</b><small>إظهار خيار ربط جهاز المدير بتنبيهات الطلبات والاختبارات.</small></span><input type="checkbox" checked={platformSettings.notifications_enabled} onChange={e=>setPlatformSettings({...platformSettings,notifications_enabled:e.target.checked})}/></label>
                  </div>
                  <div className="platform-settings-device-actions">
                    {platformSettings.notifications_enabled&&<button className="secondary-btn" type="button" onClick={enablePushNotifications}>ربط هذا الجهاز بالإشعارات</button>}
                    {platformSettings.allow_pwa_install&&!appInstalled&&<button className="secondary-btn" type="button" onClick={installApp}>تثبيت التطبيق على هذا الجهاز</button>}
                    <button className="secondary-btn" type="button" onClick={()=>window.open('/','_blank','noopener,noreferrer')}>معاينة واجهة المتقدمين</button>
                  </div>
                </section>}
                {settingsSection==='constants'&&<section className="platform-settings-card">
                  <div className="platform-settings-card-heading"><span><ShieldCheck size={18}/></span><div><h3>الثوابت التقنية المحمية</h3><p>معلومات تشغيلية للقراءة فقط. لا تظهر هنا مفاتيح أو كلمات مرور أو أسرار اتصال.</p></div></div>
                  <div className="platform-constants-grid">
                    <article><small>رابط المنصة الحالي</small><b dir="ltr">{window.location.origin}</b></article>
                    <article><small>الاستضافة</small><b>Vercel</b></article>
                    <article><small>قاعدة البيانات والمصادقة</small><b>Supabase</b></article>
                    <article><small>نوع التطبيق</small><b>تطبيق ويب قابل للتثبيت (PWA)</b></article>
                    <article><small>حماية الحسابات</small><b>مصادقة وصلاحيات من الخادم</b></article>
                    <article><small>مفاتيح الخدمات</small><b>محفوظة في إعدادات البيئة، غير قابلة للعرض هنا</b></article>
                  </div>
                  <p className="ranking-disclaimer">لا تعدّل الثوابت من واجهة الإعدادات. تغيير النطاق أو مفاتيح الخدمات أو إعدادات المصادقة يحتاج إجراءً تقنياً منفصلاً مع اختبار قبل النشر.</p>
                </section>}
              </div>
            </div>
            <div className="platform-settings-footer">
              <span>{platformSettingsUpdatedAt?'آخر حفظ: '+new Date(platformSettingsUpdatedAt).toLocaleString('ar'):'لم يتم حفظ تغييرات بعد'}</span>
              <button className="primary-btn" type="button" onClick={()=>void savePlatformSettings()} disabled={platformSettingsBusy||JSON.stringify(platformSettings)===JSON.stringify(platformSettingsSaved)}>{platformSettingsBusy?'جارٍ الحفظ...':'حفظ التغييرات'}</button>
            </div>
          </section>}
          {adminView==='control' && <section className="ranking-workspace employee-workspace platform-control-workspace">
            <div className="ranking-heading"><div><span className="eyebrow">الإدارة المركزية</span><h2>مركز الإدارة والحماية</h2><p>إدارة حسابات المديرين، النسخ الاحتياطي، ومراقبة اتصال قاعدة البيانات.</p></div><button className="secondary-btn" type="button" onClick={()=>void loadAdminCenter()} disabled={controlBusy}><RefreshCw size={16}/> تحديث المركز</button></div>
            {controlNotice&&<p className="admin-health-note" role="status">{controlNotice}</p>}
            <section className="platform-control-card">
              <div className="platform-settings-card-heading"><span><Users size={18}/></span><div><h3>إدارة مديري المنصة والصلاحيات</h3><p>إدارة صلاحية المدير الكاملة للحسابات الموجودة مسبقاً. لا يتم إنشاء حساب جديد من هذه الشاشة.</p></div></div>
              <div className="platform-control-admin-form">
                <label>البريد الإلكتروني لحساب مسجل<input type="email" value={controlAdminEmail} onChange={e=>setControlAdminEmail(e.target.value)} placeholder="name@example.com"/></label>
                <div className="platform-control-actions"><button className="primary-btn" type="button" disabled={controlBusy||!controlAdminEmail.trim()} onClick={()=>void changePlatformAdminAccess(true)}>منح صلاحية مدير</button><button className="secondary-btn" type="button" disabled={controlBusy||!controlAdminEmail.trim()} onClick={()=>void changePlatformAdminAccess(false)}>سحب صلاحية مدير</button></div>
              </div>
              <div className="ranking-table-wrap"><table className="ranking-table"><thead><tr><th>البريد الإلكتروني</th><th>تاريخ إنشاء الحساب</th><th>آخر تسجيل دخول</th><th>الصلاحية</th></tr></thead><tbody>
                {controlAdmins.map((u:any)=><tr key={u.user_id}><td>{u.email}</td><td>{u.created_at?new Date(u.created_at).toLocaleDateString('ar'):'—'}</td><td>{u.last_sign_in_at?new Date(u.last_sign_in_at).toLocaleString('ar'):'لم يسجل الدخول'}</td><td><span className="platform-admin-role">مدير المنصة</span></td></tr>)}
                {!controlAdmins.length&&<tr><td colSpan={4} className="ranking-empty">{controlBusy?'جارٍ التحميل...':'لا توجد حسابات مدير متاحة للعرض.'}</td></tr>}
              </tbody></table></div>
              <p className="ranking-disclaimer">تنبيه أمني: منح هذه الصلاحية يتيح الوصول الكامل إلى بيانات التوظيف والموارد البشرية والإعدادات. لا تمنحها إلا للأشخاص المخولين. بعد تغيير الصلاحية يلزم تسجيل الخروج والدخول مجدداً لتحديث الجلسة.</p>
            </section>
            <section className="platform-control-card">
              <div className="platform-settings-card-heading"><span><Database size={18}/></span><div><h3>النسخ الاحتياطي وتصدير البيانات</h3><p>إنشاء نسخة محفوظة داخل قاعدة البيانات مع تنزيل نسخة JSON على جهازك.</p></div></div>
              <div className="platform-control-backup-callout"><b>محتوى النسخة:</b> ملفات المتقدمين وبياناتهم، نماذج وأسئلة الاختبارات، المحاولات والإجابات، سجلات الموارد البشرية، الإعدادات، وسجل التدقيق.</div>
              <div className="platform-control-actions"><button className="primary-btn" type="button" disabled={controlBackupBusy} onClick={()=>void createPlatformBackup()}>{controlBackupBusy?'جارٍ إنشاء النسخة...':'إنشاء نسخة احتياطية وتنزيلها'}</button></div>
              <div className="ranking-table-wrap"><table className="ranking-table"><thead><tr><th>اسم النسخة</th><th>تاريخ الإنشاء</th><th>الإجراء</th></tr></thead><tbody>
                {controlBackups.map((b:any)=><tr key={b.id}><td>{b.backup_name}</td><td>{new Date(b.created_at).toLocaleString('ar')}</td><td><button className="secondary-btn" type="button" disabled={controlBackupBusy} onClick={()=>void downloadPlatformBackup(b.id,b.backup_name)}><Download size={15}/> تنزيل JSON</button></td></tr>)}
                {!controlBackups.length&&<tr><td colSpan={3} className="ranking-empty">لا توجد نسخ احتياطية محفوظة حتى الآن.</td></tr>}
              </tbody></table></div>
              <p className="ranking-disclaimer">النسخ تشمل بيانات الجداول المحددة فقط؛ لا تشمل ملفات التخزين المرفوعة فعلياً أو حسابات المستخدمين أو كلمات المرور أو مفاتيح الخدمات. لا توجد استعادة تلقائية من هذه الشاشة. احفظ ملف JSON في مكان مشفر وآمن لأنه يحتوي بيانات شخصية وسرية.</p>
            </section>
            <section className="platform-control-card">
              <div className="platform-settings-card-heading"><span><Activity size={18}/></span><div><h3>مراقبة سلامة المنصة</h3><p>فحص اتصال قاعدة البيانات وعدد السجلات الأساسية.</p></div></div>
              <div className="platform-health-grid">
                <article><span>قاعدة البيانات</span><strong className={controlHealth?.database==='connected'?'is-enabled':'is-disabled'}>{controlHealth?.database==='connected'?'متصلة':'غير مفحوصة'}</strong></article>
                <article><span>المتقدمون</span><strong>{controlHealth?.tables?.applicants??'—'}</strong></article>
                <article><span>نماذج الاختبار</span><strong>{controlHealth?.tables?.tests??'—'}</strong></article>
                <article><span>الأسئلة</span><strong>{controlHealth?.tables?.test_questions??'—'}</strong></article>
                <article><span>محاولات الاختبار</span><strong>{controlHealth?.tables?.test_attempts??'—'}</strong></article>
                <article><span>موظفو الموارد البشرية</span><strong>{controlHealth?.tables?.hr_employees??'—'}</strong></article>
                <article><span>سجل التدقيق</span><strong>{controlHealth?.tables?.hr_audit_log??'—'}</strong></article>
                <article><span>النسخ المحفوظة</span><strong>{controlHealth?.tables?.platform_backup_snapshots??'—'}</strong></article>
              </div>
              <div className="platform-control-actions"><button className="secondary-btn" type="button" disabled={controlHealthBusy} onClick={()=>void refreshAdminCenterHealth()}><RefreshCw size={15}/>{controlHealthBusy?'جارٍ الفحص...':'إعادة فحص السلامة'}</button><span className="platform-health-time">آخر فحص: {controlHealth?.checked_at?new Date(controlHealth.checked_at).toLocaleString('ar'):'لم يتم الفحص'}</span></div>
              <p className="ranking-disclaimer">هذا الفحص يتحقق من اتصال قاعدة البيانات وقراءة الجداول الرئيسية فقط. لا يمثل اختباراً شاملاً لاستضافة Vercel أو البريد أو خدمة الإشعارات أو الملفات المرفوعة.</p>
            </section>
          </section>}
          {adminView==='audit' && <section className="ranking-workspace employee-workspace">
            <div className="ranking-heading"><div><span className="eyebrow">الحوكمة والأمن</span><h2>سجل التدقيق والتنبيهات الأمنية</h2><p>يسجل تغييرات البيانات الإدارية الحساسة دون نسخ أرقام الهوية أو الرواتب أو محتوى المستندات إلى السجل.</p></div><button className="secondary-btn" type="button" onClick={async()=>{if(!supabase)return;setAuditLoading(true);const {data,error}=await supabase.from('hr_audit_log').select('id,actor_id,action,entity_type,entity_id,details,created_at').order('created_at',{ascending:false}).limit(500);if(error)setDashboardError(error.message);else{setAuditRows(data||[]);setDashboardError('')}setAuditLoading(false)}}>تحديث السجل</button></div>
            <div className="ranking-compare-toolbar" style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,flexWrap:'wrap',margin:'14px 0',padding:14,border:'1px solid var(--line)',borderRadius:10,background:'#fff'}}>
              <span>اختر حتى 3 متقدمين للمقارنة المباشرة ({compareApplicantIds.length}/3)</span>
              <button className="secondary-btn" type="button" onClick={()=>setCompareApplicantIds([])} disabled={!compareApplicantIds.length}>مسح المقارنة</button>
            </div>
            <div className="ranking-summary"><article><span>الأحداث المسجلة</span><strong>{auditRows.length}</strong></article><article><span>تعديلات</span><strong>{auditRows.filter((x:any)=>String(x.action).endsWith('UPDATE')).length}</strong></article><article><span>عمليات حذف</span><strong>{auditRows.filter((x:any)=>String(x.action).endsWith('DELETE')).length}</strong></article><article><span>آخر تسجيل</span><strong>{auditRows[0]?.created_at?new Date(auditRows[0].created_at).toLocaleDateString('ar'):'—'}</strong></article></div>
            {auditLoading?<p className="empty-answer">جارٍ تحميل سجل التدقيق...</p>:<div className="ranking-table-wrap"><table className="ranking-table"><thead><tr><th>التاريخ</th><th>العملية</th><th>الكيان</th><th>المعرف</th><th>الحقول المتغيرة</th><th>المنفذ</th></tr></thead><tbody>
              {auditRows.map((x:any)=><tr key={x.id}><td>{new Date(x.created_at).toLocaleString('ar')}</td><td>{x.action}</td><td>{x.entity_type}</td><td>{x.entity_id||'—'}</td><td>{(x.details?.changed_fields||[]).join('، ')||'—'}</td><td>{x.actor_id||'نظام / رابط متقدم'}</td></tr>)}
              {!auditRows.length&&<tr><td colSpan={6} className="ranking-empty">لا توجد أحداث مسجلة بعد.</td></tr>}
            </tbody></table></div>}
            <p className="ranking-disclaimer">التنبيهات الفورية تعتمد على اشتراك إشعارات المدير على جهازه، وعلى سماح المتصفح بالإشعارات. لا تعرض هذه الصفحة سجلات محاولات الدخول الفاشلة من مزود المصادقة.</p>
          </section>}
          {adminView==='approvals' && approvalTab==='exceptions' && <section className="ranking-workspace employee-workspace">
            <div className="ranking-heading"><div><span className="eyebrow">صلاحية حصرية لمدير المنصة</span><h2>الاستثناءات الطارئة لدخول الاختبار</h2><p>يُسمح لكل متقدم بأربع فرص طارئة كحد أقصى طوال ملفه. كل فرصة تصدر برابط مستقل لمرة واحدة وبنموذج بديل مختلف، مع تسجيل المبرر والمنفذ ومدة الصلاحية.</p></div><button className="secondary-btn" type="button" disabled={exceptionBusy} onClick={()=>void loadExamExceptions()}><RefreshCw size={16}/> تحديث السجل</button></div>
            <section className="platform-control-card">
              <div className="platform-settings-card-heading"><span><ShieldCheck size={18}/></span><div><h3>إنشاء استثناء طارئ جديد</h3><p>لا يظهر هذا الإجراء إلا بعد تسجيل الدخول بصلاحية مدير المنصة.</p></div></div>
              <div className="employee-form-grid">
                <label>المتقدم المستفيد<select value={exceptionApplicantId} onChange={e=>setExceptionApplicantId(e.target.value)}><option value="">اختر المتقدم</option>{adminApplicants.map((p:any)=><option key={p.id} value={p.id}>{p.full_name} — {p.job_title||'دون تخصص'} — {p.national_id||'دون رقم وطني'}</option>)}</select></label>
                <label>مدة صلاحية الرابط<select value={exceptionExpiryHours} onChange={e=>setExceptionExpiryHours(e.target.value)}><option value="1">ساعة واحدة</option><option value="6">6 ساعات</option><option value="12">12 ساعة</option><option value="24">24 ساعة</option><option value="48">48 ساعة</option></select></label>
                <label style={{gridColumn:'1 / -1'}}>سبب الاستثناء والمبرر التفصيلي<textarea rows={4} value={exceptionReason} onChange={e=>setExceptionReason(e.target.value)} placeholder="مثال: تعذر على المتقدم فتح رابط الاختبار بسبب خلل تقني موثق في المنصة بتاريخ... يرجى ذكر تفاصيل الحالة والإجراء المتخذ." /></label>
              </div>
              {exceptionApplicantId&&<p className="admin-health-note" role="status">الفرص الطارئة المستخدمة لهذا المتقدم: {exceptionRows.filter((r:any)=>r.applicant_id===exceptionApplicantId).length} من 4 — المتبقي: {Math.max(0,4-exceptionRows.filter((r:any)=>r.applicant_id===exceptionApplicantId).length)}</p>}
              <div className="platform-control-actions"><button className="primary-btn" type="button" disabled={exceptionBusy||!exceptionApplicantId||exceptionRows.filter((r:any)=>r.applicant_id===exceptionApplicantId).length>=4||exceptionReason.trim().length<15} onClick={()=>void createExamException()}>{exceptionBusy?'جارٍ إصدار الاستثناء...':'إصدار رابط استثناء طارئ'}</button></div>
              {exceptionNotice&&<p className="admin-health-note" role="status">{exceptionNotice}</p>}
              {exceptionCreatedLink&&<div className="platform-control-card" style={{marginTop:14}}>
                <b>الرابط الخاص الذي تم إصداره</b>
                <p>هذا الرابط مخصص للمتقدم المحدد فقط، وتنتهي صلاحيته حسب المدة المختارة. أرسله مباشرة إلى صاحبه ولا تنشره في مكان عام.</p>
                <input dir="ltr" readOnly value={exceptionCreatedLink} onFocus={e=>e.currentTarget.select()} />
                <div className="platform-control-actions"><button className="primary-btn" type="button" onClick={()=>{void navigator.clipboard?.writeText(exceptionCreatedLink);setExceptionNotice('تم نسخ رابط الاستثناء.')}}>نسخ الرابط</button><button className="secondary-btn" type="button" onClick={()=>window.open('https://wa.me/?text='+encodeURIComponent('مرحباً، هذا رابط الاختبار الاستثنائي الخاص بك لدى شركة ألوان الكناري للصناعات الغذائية: '+exceptionCreatedLink),'_blank','noopener,noreferrer')}>إرساله عبر واتساب</button></div>
              </div>}
              <p className="ranking-disclaimer">ضوابط الحماية: الحد الأعلى أربع فرص طارئة لكل متقدم، وكل رابط مستقل ومرة واحدة فقط، مرتبط بملف المتقدم ونموذج بديل غير مكرر. تُحتسب الفرص الصادرة حتى عند انتهاء الرابط أو سحبه، وتُسجل جميع العمليات في سجل التدقيق. لا يمنح الرابط أي صلاحيات إدارية.</p>
            </section>
            <section className="platform-control-card">
              <div className="table-title"><div><h3>سجل الاستثناءات الصادرة</h3><p>الشفافية والمراجعة اللاحقة لجميع الروابط الاستثنائية.</p></div><span className="admin-live-status">{exceptionRows.length} استثناء</span></div>
              {exceptionBusy&&!exceptionRows.length?<p className="empty-answer">جارٍ تحميل سجل الاستثناءات...</p>:<div className="ranking-table-wrap"><table className="ranking-table"><thead><tr><th>المتقدم</th><th>الرقم الوطني</th><th>المبرر</th><th>تاريخ الإصدار</th><th>انتهاء الصلاحية</th><th>حالة الرابط</th><th>الإجراء</th></tr></thead><tbody>
                {exceptionRows.map((r:any)=>{const expired=new Date(r.expires_at).getTime()<=Date.now();const revoked=!!r.revoked_at;const active=!expired&&!revoked&&!r.used_at;return <tr key={r.id}><td><b>{r.full_name}</b><small>{r.job_title||'—'}</small></td><td>{r.national_id||'—'}</td><td>{r.reason}</td><td>{new Date(r.created_at).toLocaleString('ar')}</td><td>{new Date(r.expires_at).toLocaleString('ar')}</td><td>{revoked?'مسحوب':expired?'منتهي':r.used_at?'تم فتح الرابط':'صالح ولم يُستخدم'}</td><td><div className="ranking-row-actions">{active&&<button type="button" className="secondary-btn" onClick={()=>{const url=window.location.origin+'/?token='+r.access_token;void navigator.clipboard?.writeText(url);setExceptionNotice('تم نسخ رابط المتقدم '+r.full_name)}}>نسخ الرابط</button>}{active&&!r.used_at&&<button type="button" className="secondary-btn" disabled={exceptionBusy} onClick={()=>void revokeExamException(r.id)}>سحب الرابط</button>}</div></td></tr>})}
                {!exceptionRows.length&&<tr><td colSpan={7} className="ranking-empty">لا توجد استثناءات طارئة صادرة حتى الآن.</td></tr>}
              </tbody></table></div>}
            </section>
          </section>}
          {adminView==='approvals' && <section className="approval-hub-tabs" aria-label="أقسام الاعتماد والصلاحيات">
            <div className="ranking-heading"><div><span className="eyebrow">مركز موحد للطلبات</span><h2>منح الصلاحيات والاعتماد</h2><p>جميع طلبات الإدارة في مكان واحد، بما فيها طلبات إنشاء حسابات الموظفين الرسميين بعد التسجيل لأول مرة.</p></div><span className="admin-live-status">بوابة اعتماد موحدة</span></div>
            <div className="reports-mode-tabs">
              <button type="button" className={approvalTab==='employeeAccounts'?'active':''} onClick={()=>{setApprovalTab('employeeAccounts');void loadEmployeeAccountRequests()}}><UserRound size={17}/> اعتماد حسابات الموظفين</button>
              <button type="button" className={approvalTab==='retakes'?'active':''} onClick={async()=>{setApprovalTab('retakes');setRetakeLoading(true);const {data,error}=await supabase!.rpc('get_admin_exam_retake_requests');if(error)setDashboardError(error.message);else setRetakeRows(data||[]);setRetakeLoading(false)}}><RefreshCw size={17}/> إعادة الاختبار</button>
              <button type="button" className={approvalTab==='exceptions'?'active':''} onClick={()=>{setApprovalTab('exceptions');void loadExamExceptions()}}><Siren size={17}/> الاستثناءات الطارئة</button>
            </div>
            <div className="approval-exam-preview-access" style={{marginTop:18,padding:18,border:'1px solid #d8e2dc',borderRadius:14,background:'#f7faf8'}}>
              <div style={{display:'flex',alignItems:'center',gap:12,flexWrap:'wrap',justifyContent:'space-between'}}>
                <div><b style={{display:'block',marginBottom:5}}>صلاحيات مدير المنصة للاختبارات</b><span style={{color:'#52635a'}}>معاينة جميع النماذج والأسئلة كما يراها المتقدم، دون إنشاء محاولة حقيقية أو التأثير على سجلات المرشحين.</span></div>
                <button type="button" className="primary-btn" onClick={()=>{setPreviewModelId(questionBank[0]?.test_id||'');setPreviewQuestionIndex(0);setPreviewAnswers({});setPreviewShowAnswer(false);setPreviewStarted(false);setPreviewComplete(false);navigateAdminView('examPreview')}}><ShieldCheck size={17}/> فتح صلاحية معاينة الاختبارات</button>
              </div>
            </div>
          </section>}
          {adminView==='approvals' && approvalTab==='employeeAccounts' && <section className="ranking-workspace employee-workspace">
            <div className="ranking-heading"><div><span className="eyebrow">إدارة الحسابات الرسمية</span><h2>طلبات اعتماد حسابات الموظفين</h2><p>راجع بيانات الموظف بعد التحقق من وسيلة التواصل ثم اعتمد الحساب أو ارفضه مع توضيح السبب.</p></div><button className="secondary-btn" onClick={() => void loadEmployeeAccountRequests()} disabled={employeeAccountBusy}><RefreshCw size={16}/> تحديث الطلبات</button></div>
            {employeeAccountNotice && <p role="status" className="setup-note">{employeeAccountNotice}</p>}
            {employeeAccountBusy && <p>جارٍ تحميل الطلبات...</p>}
            {!employeeAccountBusy && employeeAccountRequests.length===0 && <p className="empty-answer">لا توجد طلبات اعتماد معلقة حالياً.</p>}
            <div className="candidate-feedback-admin-list">{employeeAccountRequests.map((r:any)=><article key={r.id}>
              <header><b>{r.requested_full_name||r.roster?.full_name||'موظف'} — {r.employee_no}</b><small>{r.requested_at ? new Date(r.requested_at).toLocaleString('ar') : '—'}</small></header>
              {r.roster?.is_active===false && <p className="setup-note">هذا الكود غير موجود في كشف الموظفين النشط حالياً؛ تم قبول الطلب للمراجعة اليدوية فقط ولن تُمنح الصلاحية قبل تحقق مدير المنصة.</p>}
              {r.requested_full_name && r.roster?.full_name && r.requested_full_name.trim()!==r.roster.full_name.trim() && <p className="setup-note">الاسم المدخل: {r.requested_full_name} — الاسم في سجل الشركة: {r.roster.full_name}. يرجى المطابقة قبل الاعتماد.</p>}
              <div className="employee-account-profile-grid"><p><b>الإدارة:</b> {r.department_label||'—'}</p><p><b>القسم:</b> {r.section_name||'—'}</p><p><b>الوردية:</b> {r.shift_label||'—'}</p><p><b>المسمى:</b> {r.job_title||'—'}</p><p><b>الفئة:</b> {r.employee_category||'—'}</p><p><b>المسؤول المباشر:</b> {r.direct_manager_name||'—'}</p><p><b>البريد الموثق:</b> {r.roster?.contact_email||'—'}</p></div>
              <label className="employee-account-permission">الصلاحية بعد الاعتماد<select value={employeeAccountAccess[r.id]||'leave_request'} onChange={e=>setEmployeeAccountAccess(old=>({...old,[r.id]:e.target.value}))}><option value="leave_request">موظف — نافذة طلب إجازة فقط</option><option value="direct_manager">مسؤول مباشر — طلب إجازة + اعتماد + توقيع</option></select></label>
              <label className="employee-account-permission">ربط المسؤول المباشر لهذا الموظف<select value={employeeAccountManagerSelections[r.id]||''} onChange={e=>setEmployeeAccountManagerSelections(old=>({...old,[r.id]:e.target.value}))}><option value="">يُحدد لاحقاً من إدارة المنصة</option>{employeeAccountManagers.map((m:any)=><option key={m.user_id} value={m.user_id}>{m.display_name} — {m.employee_code}{m.department_label?' · '+m.department_label:''}</option>)}</select></label>
              <div className="dashboard-header-actions"><button className="primary-btn" disabled={employeeAccountBusy} onClick={() => void decideEmployeeAccount(r.id,'approve')}>اعتماد الصلاحية والحساب</button><button className="secondary-btn" disabled={employeeAccountBusy} onClick={() => void decideEmployeeAccount(r.id,'reject')}>رفض الطلب</button></div>
            </article>)}</div>
          </section>}
          {adminView==='approvals' && approvalTab==='retakes' && <section className="ranking-workspace employee-workspace"><div className="ranking-heading"><div><span className="eyebrow">صلاحية مدير المنصة</span><h2>نافذة اعتماد طلبات إعادة الاختبار</h2><p>تصل الطلبات الجديدة إلى مدير المنصة، وتُراجع هنا حصرياً قبل إصدار رابط محاولة جديد أو رفض الطلب.</p></div><button type="button" className="secondary-btn" onClick={async()=>{setRetakeLoading(true);const {data,error}=await supabase!.rpc('get_admin_exam_retake_requests');if(error)setDashboardError(error.message);else setRetakeRows(data||[]);setRetakeLoading(false)}}>تحديث الطلبات</button></div>{retakeLoading?<p>جارٍ تحميل الطلبات...</p>:<div className="candidate-feedback-admin-list">{retakeRows.map((r:any)=><article key={r.id}><header><b>{r.full_name} — {r.job_title||'دون تخصص'}</b><small>{new Date(r.created_at).toLocaleString('ar')} · {r.status==='pending'?'بانتظار المراجعة':r.status==='approved'?'تمت الموافقة':'مرفوض'}</small></header><p><b>الرقم الوطني:</b> {r.national_id||'—'}</p><p><b>البريد:</b> {r.email||'—'}</p><p><b>سبب الطلب:</b> {r.reason}</p>{r.new_access_token&&<p dir="ltr"><a href={'/?token='+r.new_access_token} target="_blank" rel="noreferrer">رابط محاولة الإعادة المعتمدة</a></p>}{r.status==='pending'&&<div className="dashboard-header-actions"><button className="primary-btn" type="button" onClick={async()=>{const {data,error}=await supabase!.rpc('review_candidate_exam_retake',{p_request_id:r.id,p_decision:'approved'});if(error){setDashboardError(error.message);return}const {data:rows}=await supabase!.rpc('get_admin_exam_retake_requests');setRetakeRows(rows||[]);setDashboardError(data?.access_token?'تمت الموافقة. رابط الإعادة الجديد ظاهر في الطلب ويمكن إرساله للمتقدم.':'تمت الموافقة على الطلب.')}}>الموافقة وإصدار رابط جديد</button><button className="secondary-btn" type="button" onClick={async()=>{const {error}=await supabase!.rpc('review_candidate_exam_retake',{p_request_id:r.id,p_decision:'rejected'});if(error){setDashboardError(error.message);return}const {data}=await supabase!.rpc('get_admin_exam_retake_requests');setRetakeRows(data||[]);}}>رفض الطلب</button></div>}</article>)}{!retakeRows.length&&<p className="empty-answer">لا توجد طلبات إعادة اختبار حتى الآن.</p>}</div>}</section>}
          {adminView==='feedback' && <section className="ranking-workspace employee-workspace">
            <div className="ranking-heading"><div><span className="eyebrow">صوت المتقدمين</span><h2>تقرير ملاحظات وآراء المتقدمين</h2><p>مراجعة الصعوبات والمعوقات والمميزات والاقتراحات الواردة من المتقدمين.</p></div><div className="dashboard-header-actions"><button type="button" className="secondary-btn" onClick={exportCandidateFeedback} disabled={!filteredFeedbackRows.length}>تصدير التقرير CSV</button><button type="button" className="secondary-btn" onClick={async()=>{setFeedbackLoading(true);const {data,error}=await supabase!.from('candidate_platform_feedback').select('id,created_at,feedback_type,experience_rating,difficulties,obstacles,useful_features,suggestions,additional_notes,specialty_label').order('created_at',{ascending:false}).limit(500);if(error)setDashboardError(error.message);else{setFeedbackRows(data||[]);setDashboardError('')}setFeedbackLoading(false)}}>تحديث التقرير</button></div></div>
            <div className="employee-form-grid feedback-report-filters">
              <label>بحث في الملاحظات<input value={feedbackSearch} onChange={e=>setFeedbackSearch(e.target.value)} placeholder="ابحث في الصعوبات والاقتراحات والملاحظات..."/></label>
              <label>من تاريخ<input type="date" value={feedbackFromDate} onChange={e=>setFeedbackFromDate(e.target.value)}/></label>
              <label>إلى تاريخ<input type="date" value={feedbackToDate} onChange={e=>setFeedbackToDate(e.target.value)}/></label>
              <button type="button" className="secondary-btn" onClick={()=>{setFeedbackSearch('');setFeedbackFromDate('');setFeedbackToDate('')}}>مسح عوامل التصفية</button>
            </div>
            {feedbackLoading?<p className="empty-answer">جارٍ تحميل آراء المتقدمين...</p>:<><div className="ranking-summary"><article><span>إجمالي الآراء</span><strong>{filteredFeedbackRows.length} من {feedbackRows.length}</strong></article><article><span>متوسط التقييم</span><strong>{filteredFeedbackRows.length?(filteredFeedbackRows.reduce((n:any,x:any)=>n+(x.experience_rating||0),0)/Math.max(1,filteredFeedbackRows.filter((x:any)=>x.experience_rating).length)).toFixed(1):'—'} / 5</strong></article><article><span>آراء تتضمن اقتراحات</span><strong>{filteredFeedbackRows.filter((x:any)=>x.suggestions).length}</strong></article><article><span>بلاغات صعوبات/معوقات</span><strong>{filteredFeedbackRows.filter((x:any)=>x.difficulties||x.obstacles).length}</strong></article></div>
            <div className="candidate-feedback-admin-list">{filteredFeedbackRows.map((f:any)=><article key={f.id}><header><b>تقييم التجربة: {f.experience_rating??'—'} / 5</b><small>{new Date(f.created_at).toLocaleString('ar')} · {f.feedback_type==='suggestion'?'اقتراح':f.feedback_type==='difficulty'?'صعوبة':f.feedback_type==='obstacle'?'معوق':f.feedback_type==='feature'?'ميزة':'ملاحظة عامة'}</small></header>{f.specialty_label&&<p><b>التخصص:</b> {f.specialty_label}</p>}{f.difficulties&&<p><b>الصعوبات:</b> {f.difficulties}</p>}{f.obstacles&&<p><b>المعوقات:</b> {f.obstacles}</p>}{f.useful_features?.length>0&&<p><b>المميزات المستفاد منها:</b> {f.useful_features.join('، ')}</p>}{f.suggestions&&<p><b>اقتراحات التطوير:</b> {f.suggestions}</p>}{f.additional_notes&&<p><b>ملاحظات أخرى:</b> {f.additional_notes}</p>}</article>)}{!filteredFeedbackRows.length&&<p className="empty-answer">لا توجد ملاحظات تطابق عوامل البحث والتصفية الحالية.</p>}</div></>}</section>}
          {adminView==='operations' && <section className="ranking-workspace employee-workspace">
            <div className="ranking-heading"><div><span className="eyebrow">إدارة الدوام</span><h2>الحضور والانصراف والإجازات</h2><p>تسجيل حالة الدوام ومراجعة طلبات الإجازة.</p></div><span className="admin-live-status">{leaveRows.filter((l:any)=>l.status==='pending').length} طلبات معلقة</span></div>
            <div className="employee-form-grid">
              <label>الموظف<select value={attendanceForm.employee_id} onChange={e=>setAttendanceForm({...attendanceForm,employee_id:e.target.value})}><option value="">اختر الموظف</option>{employeeRows.map((e:any)=><option key={e.id} value={e.id}>{e.employee_no} — {e.full_name}</option>)}</select></label>
              <label>حالة الدوام<select value={attendanceForm.status} onChange={e=>setAttendanceForm({...attendanceForm,status:e.target.value})}><option value="present">حاضر</option><option value="late">متأخر</option><option value="absent">غائب</option><option value="permission">استئذان</option><option value="remote">عمل عن بُعد</option></select></label>
              <label>ملاحظات<input value={attendanceForm.notes} onChange={e=>setAttendanceForm({...attendanceForm,notes:e.target.value})}/></label>
              <button type="button" className="primary-btn" disabled={operationsLoading} onClick={async()=>{
                if(!supabase||!attendanceForm.employee_id){setOperationsError('اختر الموظف أولاً.');return;}
                setOperationsLoading(true);const localDate=new Intl.DateTimeFormat('en-CA').format(new Date());
                const {error}=await supabase.from('hr_attendance').upsert({employee_id:attendanceForm.employee_id,attendance_date:localDate,status:attendanceForm.status,check_in:attendanceForm.status==='present'||attendanceForm.status==='late'?new Date().toISOString():null,notes:attendanceForm.notes.trim()||null},{onConflict:'employee_id,attendance_date'});
                if(error)setOperationsError(error.message);else{setOperationsError('تم حفظ حالة الدوام لهذا اليوم.');const {data}=await supabase.from('hr_attendance').select('id,attendance_date,check_in,check_out,status,notes,hr_employees(employee_no,full_name)').order('attendance_date',{ascending:false}).limit(300);setAttendanceRows(data||[]);}
                setOperationsLoading(false);
              }}>{operationsLoading?'جارٍ الحفظ...':'حفظ الدوام اليومي'}</button>
            </div>
            {operationsError&&<p className="setup-note" role="status">{operationsError}</p>}
            <div className="table-title"><div><h2>سجل الحضور</h2><p>أحدث السجلات</p></div></div>
            <div className="ranking-table-wrap"><table className="ranking-table"><thead><tr><th>التاريخ</th><th>رقم الموظف</th><th>الموظف</th><th>الحالة</th><th>وقت الدخول</th><th>ملاحظات</th></tr></thead><tbody>
              {attendanceRows.map((r:any)=><tr key={r.id}><td>{r.attendance_date}</td><td>{r.hr_employees?.employee_no||'—'}</td><td>{r.hr_employees?.full_name||'—'}</td><td>{({present:'حاضر',late:'متأخر',absent:'غائب',permission:'استئذان',remote:'عن بُعد'} as any)[r.status]||r.status}</td><td>{r.check_in?new Date(r.check_in).toLocaleTimeString('ar',{hour:'2-digit',minute:'2-digit'}):'—'}</td><td>{r.notes||'—'}</td></tr>)}
              {!attendanceRows.length&&<tr><td colSpan={6} className="ranking-empty">{operationsLoading?'جارٍ التحميل...':'لا توجد سجلات حضور.'}</td></tr>}
            </tbody></table></div>
            <div className="table-title"><div><h2>طلبات الإجازات</h2><p>اعتماد الطلبات أو رفضها</p></div></div>
            <div className="ranking-table-wrap"><table className="ranking-table"><thead><tr><th>الموظف</th><th>النوع</th><th>من</th><th>إلى</th><th>السبب</th><th>الحالة</th><th>قرار</th></tr></thead><tbody>
              {leaveRows.map((l:any)=><tr key={l.id}><td>{l.hr_employees?.full_name||'—'}</td><td>{l.leave_type}</td><td>{l.start_date}</td><td>{l.end_date}</td><td>{l.reason||'—'}</td><td>{({pending:'قيد المراجعة',approved:'معتمدة',rejected:'مرفوضة',cancelled:'ملغاة'} as any)[l.status]||l.status}</td><td>{l.status==='pending'?<span className="muted-note">بانتظار الاعتماد عبر مسار الإجازات المتتابع</span>:'—'}</td></tr>)}
              {!leaveRows.length&&<tr><td colSpan={7} className="ranking-empty">لا توجد طلبات إجازة.</td></tr>}
            </tbody></table></div>
          </section>}
          {(adminView==='contracts'||adminView==='cases'||adminView==='departments')&&<section className="ranking-workspace employee-workspace">
            <div className="ranking-heading"><div><span className="eyebrow">إدارة الموارد البشرية</span><h2>{adminView==='contracts'?'إدارة العقود':adminView==='cases'?'الشكاوى والتحقيقات والجزاءات':'الإدارات والأقسام'}</h2><p>سجلات مرتبطة بملفات الموظفين.</p></div></div>
            {hrModuleError&&<p className="setup-note">{hrModuleError}</p>}
            {adminView==='contracts'&&<>
              <div className="employee-form-grid">
                <label>الموظف<select value={hrForm.employee_id} onChange={e=>setHrForm({...hrForm,employee_id:e.target.value})}><option value="">اختر الموظف</option>{employeeRows.map((e:any)=><option key={e.id} value={e.id}>{e.employee_no} — {e.full_name}</option>)}</select></label>
                <label>نوع العقد<select value={hrForm.contract_type} onChange={e=>setHrForm({...hrForm,contract_type:e.target.value})}><option value="fixed_term">محدد المدة</option><option value="unlimited">غير محدد المدة</option><option value="temporary">مؤقت</option><option value="training">تدريب</option></select></label>
                <label>بداية العقد<input type="date" value={hrForm.start_date} onChange={e=>setHrForm({...hrForm,start_date:e.target.value})}/></label>
                <label>نهاية العقد<input type="date" value={hrForm.end_date} onChange={e=>setHrForm({...hrForm,end_date:e.target.value})}/></label>
                <label>الراتب<input type="number" min="0" value={hrForm.salary} onChange={e=>setHrForm({...hrForm,salary:e.target.value})}/></label>
                <button className="primary-btn" type="button" disabled={hrModuleBusy} onClick={async()=>{if(!supabase||!hrForm.employee_id||!hrForm.start_date){setHrModuleError('حدد الموظف وتاريخ بداية العقد.');return;}setHrModuleBusy(true);const {error}=await supabase.from('hr_employee_contracts').insert({employee_id:hrForm.employee_id,contract_type:hrForm.contract_type,start_date:hrForm.start_date,end_date:hrForm.end_date||null,salary:hrForm.salary?Number(hrForm.salary):null});if(error)setHrModuleError(error.message);else{setHrModuleError('تم حفظ العقد.');const {data}=await supabase.from('hr_employee_contracts').select('id,contract_type,start_date,end_date,salary,hr_employees(employee_no,full_name)').order('created_at',{ascending:false}).limit(300);setContractRows(data||[]);}setHrModuleBusy(false)}}>حفظ العقد</button>
              </div>
              <div className="ranking-table-wrap"><table className="ranking-table"><thead><tr><th>الموظف</th><th>نوع العقد</th><th>من</th><th>إلى</th><th>الراتب</th></tr></thead><tbody>{contractRows.map((r:any)=><tr key={r.id}><td>{r.hr_employees?.full_name||'—'}</td><td>{r.contract_type}</td><td>{r.start_date}</td><td>{r.end_date||'مفتوح'}</td><td>{r.salary??'—'}</td></tr>)}{!contractRows.length&&<tr><td colSpan={5} className="ranking-empty">لا توجد عقود مسجلة.</td></tr>}</tbody></table></div>
            </>}
            {adminView==='cases'&&<>
              <div className="employee-form-grid">
                <label>الموظف<select value={hrForm.employee_id} onChange={e=>setHrForm({...hrForm,employee_id:e.target.value})}><option value="">اختر الموظف</option>{employeeRows.map((e:any)=><option key={e.id} value={e.id}>{e.employee_no} — {e.full_name}</option>)}</select></label>
                <label>نوع الحالة<select value={hrForm.case_type} onChange={e=>setHrForm({...hrForm,case_type:e.target.value})}><option value="complaint">شكوى</option><option value="investigation">تحقيق</option><option value="disciplinary">جزاء</option><option value="commendation">شكر وتقدير</option></select></label>
                <label>عنوان الحالة<input value={hrForm.subject} onChange={e=>setHrForm({...hrForm,subject:e.target.value})}/></label>
                <label>التفاصيل<textarea value={hrForm.details} onChange={e=>setHrForm({...hrForm,details:e.target.value})}/></label>
                <button className="primary-btn" type="button" disabled={hrModuleBusy} onClick={async()=>{if(!supabase||!hrForm.employee_id||!hrForm.subject.trim()||!hrForm.details.trim()){setHrModuleError('أكمل الموظف والعنوان والتفاصيل.');return;}setHrModuleBusy(true);const {error}=await supabase.from('hr_employee_cases').insert({employee_id:hrForm.employee_id,case_type:hrForm.case_type,subject:hrForm.subject.trim(),details:hrForm.details.trim()});if(error)setHrModuleError(error.message);else{setHrModuleError('تم تسجيل الحالة بسرية.');const {data}=await supabase.from('hr_employee_cases').select('id,case_type,subject,details,case_date,status,outcome,hr_employees(employee_no,full_name)').order('created_at',{ascending:false}).limit(300);setCaseRows(data||[]);setHrForm({...hrForm,subject:'',details:''});}setHrModuleBusy(false)}}>تسجيل الحالة</button>
              </div>
              <div className="ranking-table-wrap"><table className="ranking-table"><thead><tr><th>الموظف</th><th>النوع</th><th>الموضوع</th><th>التاريخ</th><th>الحالة</th></tr></thead><tbody>{caseRows.map((r:any)=><tr key={r.id}><td>{r.hr_employees?.full_name||'—'}</td><td>{r.case_type}</td><td>{r.subject}</td><td>{r.case_date}</td><td>{r.status}</td></tr>)}{!caseRows.length&&<tr><td colSpan={5} className="ranking-empty">لا توجد حالات مسجلة.</td></tr>}</tbody></table></div>
            </>}
            {adminView==='departments'&&<>
              <div className="employee-form-grid"><label>اسم الإدارة أو القسم<input value={hrForm.department_name} onChange={e=>setHrForm({...hrForm,department_name:e.target.value})}/></label><label>الرمز<input value={hrForm.department_code} onChange={e=>setHrForm({...hrForm,department_code:e.target.value})}/></label><label>المسؤول<input value={hrForm.manager_name} onChange={e=>setHrForm({...hrForm,manager_name:e.target.value})}/></label><button className="primary-btn" type="button" onClick={async()=>{if(!supabase||!hrForm.department_name.trim()){setHrModuleError('أدخل اسم الإدارة أو القسم.');return;}setHrModuleBusy(true);const {error}=await supabase.from('hr_departments').insert({name:hrForm.department_name.trim(),code:hrForm.department_code.trim()||null,manager_name:hrForm.manager_name.trim()||null});if(error)setHrModuleError(error.message);else{setHrModuleError('تمت الإضافة.');const {data}=await supabase.from('hr_departments').select('id,name,code,manager_name,is_active').order('name');setDepartmentRows(data||[]);}setHrModuleBusy(false)}}>إضافة قسم</button></div>
              <div className="ranking-table-wrap"><table className="ranking-table"><thead><tr><th>الإدارة / القسم</th><th>الرمز</th><th>المسؤول</th><th>الحالة</th></tr></thead><tbody>{departmentRows.map((r:any)=><tr key={r.id}><td>{r.name}</td><td>{r.code||'—'}</td><td>{r.manager_name||'—'}</td><td>{r.is_active?'نشط':'غير نشط'}</td></tr>)}{!departmentRows.length&&<tr><td colSpan={4} className="ranking-empty">لا توجد أقسام مسجلة.</td></tr>}</tbody></table></div>
            </>}
          </section>}
          {adminView==='leaves' && <LeaveManagement mode="admin" />}
          {adminView==='employees' && <section className="ranking-workspace employee-workspace">
            <div className="ranking-heading"><div><span className="eyebrow">شؤون الموظفين</span><h2>سجل الموظفين</h2><p>إضافة الموظفين والبحث في السجل الوظيفي.</p></div><span className="admin-live-status">{employeeRows.length} موظف</span></div>
            <div className="employee-form-grid">
              <label>الرقم الوظيفي<input value={employeeForm.employee_no} onChange={e=>setEmployeeForm({...employeeForm,employee_no:e.target.value})}/></label>
              <label>اسم الموظف<input value={employeeForm.full_name} onChange={e=>setEmployeeForm({...employeeForm,full_name:e.target.value})}/></label>
              <label>المسمى الوظيفي<input value={employeeForm.job_title} onChange={e=>setEmployeeForm({...employeeForm,job_title:e.target.value})}/></label>
              <label>الإدارة / القسم<input value={employeeForm.department_name} onChange={e=>setEmployeeForm({...employeeForm,department_name:e.target.value})}/></label>
              <label>رقم الجوال<input value={employeeForm.phone} onChange={e=>setEmployeeForm({...employeeForm,phone:e.target.value})}/></label>
              <label>تاريخ التعيين<input type="date" value={employeeForm.hire_date} onChange={e=>setEmployeeForm({...employeeForm,hire_date:e.target.value})}/></label>
              <button type="button" className="primary-btn" disabled={employeeLoading} onClick={async()=>{
                if(!supabase||!employeeForm.employee_no.trim()||!employeeForm.full_name.trim()||!employeeForm.job_title.trim()){setEmployeeError('أدخل الرقم الوظيفي والاسم والمسمى الوظيفي.');return;}
                setEmployeeLoading(true);setEmployeeError('');
                let departmentId:string|null=null;
                if(employeeForm.department_name.trim()){
                  const {data:dept,error:deptRead}=await supabase.from('hr_departments').select('id').eq('name',employeeForm.department_name.trim()).maybeSingle();
                  if(deptRead){setEmployeeError(deptRead.message);setEmployeeLoading(false);return;}
                  if(dept)departmentId=dept.id;
                  else{const {data:newDept,error:newDeptError}=await supabase.from('hr_departments').insert({name:employeeForm.department_name.trim()}).select('id').single();if(newDeptError){setEmployeeError(newDeptError.message);setEmployeeLoading(false);return;}departmentId=newDept.id;}
                }
                const {error}=await supabase.from('hr_employees').insert({employee_no:employeeForm.employee_no.trim(),full_name:employeeForm.full_name.trim(),job_title:employeeForm.job_title.trim(),phone:employeeForm.phone.trim()||null,hire_date:employeeForm.hire_date||null,department_id:departmentId});
                if(error)setEmployeeError(error.message);
                else{setEmployeeForm({employee_no:'',full_name:'',phone:'',job_title:'',department_name:'',hire_date:''});setEmployeeError('تم حفظ الموظف.');}
                const {data}=await supabase.from('hr_employees').select('id,employee_no,full_name,phone,job_title,employment_status,hire_date,hr_departments(name)').order('created_at',{ascending:false}).limit(500);setEmployeeRows(data||[]);setEmployeeLoading(false);
              }}>{employeeLoading?'جارٍ الحفظ...':'إضافة موظف'}</button>
            </div>
            {employeeError&&<p className="setup-note" role="status">{employeeError}</p>}
            <div className="employee-list-toolbar"><input placeholder="بحث بالاسم أو الرقم أو المسمى..." value={employeeSearch} onChange={e=>setEmployeeSearch(e.target.value)}/><button className="secondary-btn" type="button" onClick={async()=>{if(!supabase)return;setEmployeeLoading(true);const {data,error}=await supabase.from('hr_employees').select('id,employee_no,full_name,phone,job_title,employment_status,hire_date,hr_departments(name)').order('created_at',{ascending:false}).limit(500);if(error)setEmployeeError(error.message);else setEmployeeRows(data||[]);setEmployeeLoading(false)}}>تحميل / تحديث</button></div>
            <div className="ranking-table-wrap"><table className="ranking-table"><thead><tr><th>الرقم</th><th>الموظف</th><th>المسمى</th><th>القسم</th><th>الجوال</th><th>التعيين</th><th>الحالة</th></tr></thead><tbody>
              {employeeRows.filter((e:any)=>[e.employee_no,e.full_name,e.job_title,e.hr_departments?.name].some(v=>String(v||'').toLocaleLowerCase('ar').includes(employeeSearch.trim().toLocaleLowerCase('ar')))).map((e:any)=><tr key={e.id}><td>{e.employee_no}</td><td><b>{e.full_name}</b></td><td>{e.job_title}</td><td>{e.hr_departments?.name||'—'}</td><td>{e.phone||'—'}</td><td>{e.hire_date||'—'}</td><td>{({active:'على رأس العمل',on_leave:'إجازة',suspended:'موقوف',terminated:'منتهي الخدمة'} as any)[e.employment_status]||e.employment_status}</td></tr>)}
              {!employeeRows.length&&<tr><td colSpan={7} className="ranking-empty">{employeeLoading?'جارٍ التحميل...':'لا يوجد موظفون مسجلون بعد.'}</td></tr>}
            </tbody></table></div>
          </section>}
          {adminView==='ranking' && <section className="ranking-workspace">
            <div className="ranking-heading"><div><span className="eyebrow">تحليل المفاضلة الوظيفية</span><h2>ترتيب المتقدمين ومعدلاتهم</h2><p>ترتيب موزون حسب الاختبار والخبرة والمؤهل والتقييم العملي والمقابلة، وفق أوزان التخصص المعتمدة.</p></div><button className="secondary-btn" type="button" onClick={exportRanking}>تصدير الترتيب CSV</button></div>
            <div className="ranking-filters">
              <label>الوظيفة<select value={rankingJobFilter} onChange={e=>setRankingJobFilter(e.target.value)}><option value="all">كل الوظائف</option>{rankingJobs.map((job:string)=><option key={job} value={job}>{job}</option>)}</select></label>
              <label>الحد الأدنى للمعدل<select value={rankingMinimum} onChange={e=>setRankingMinimum(e.target.value)}><option value="0">كل المعدلات</option><option value="50">50% فأعلى</option><option value="60">60% فأعلى</option><option value="70">70% فأعلى</option><option value="80">80% فأعلى</option><option value="90">90% فأعلى</option></select></label>
            </div>
            <div className="ranking-summary">
              <article><span>عدد أصحاب النتائج</span><strong>{rankingLoading?'…':rankedApplicants.length}</strong></article>
              <article><span>متوسط المعدلات</span><strong>{rankingAverage}%</strong></article>
              <article><span>أعلى معدل</span><strong>{rankedApplicants[0]?.scorePercent??0}%</strong></article>
              <article><span>بانتظار التصحيح</span><strong>{rankingPendingReview}</strong></article>
            </div>
            <div className="ranking-table-wrap"><table className="ranking-table">
              <thead><tr><th>مقارنة</th><th>الترتيب</th><th>اسم المتقدم</th><th>الوظيفة</th><th>درجة الاختبار</th><th>معدل المفاضلة الموزون</th><th>حالة الاختبار</th><th>قرار التوظيف</th><th>الملف</th></tr></thead>
              <tbody>{rankedApplicants.length?rankedApplicants.map((p:any,i:number)=><tr key={p.id}>
                <td><input aria-label={'إضافة '+p.full_name+' للمقارنة'} type="checkbox" checked={compareApplicantIds.includes(p.id)} disabled={!compareApplicantIds.includes(p.id)&&compareApplicantIds.length>=3} onChange={e=>setCompareApplicantIds(old=>e.target.checked?[...old,p.id]:old.filter(id=>id!==p.id))}/></td>
                <td><span className={i===0?'rank-number first':i===1?'rank-number second':'rank-number'}>{i+1}</span></td>
                <td><b>{p.full_name}</b></td><td>{p.job_title||'—'}</td><td>{p.total_score} / {p.total_points}</td>
                <td><span className="rank-percent">{p.scorePercent.toFixed(2)}%</span></td>
                <td>{p.attempt_status==='completed'?'مكتمل':p.attempt_status==='pending_manual_review'?'بانتظار التصحيح':'قيد الاختبار'}</td>
                <td>{hiringStatusLabels[p.hiring_status]||'جديد'}</td>
                <td><div className="ranking-row-actions"><button className="secondary-btn" type="button" onClick={()=>openApplicantEvaluation(p)}>إدخال التقييم</button><button className="secondary-btn" type="button" onClick={()=>{setSelectedApplicantId(p.id);setSelectedAttemptId('');navigateAdminView('overview')}}>فتح الملف</button></div></td>
              </tr>):<tr><td colSpan={9} className="ranking-empty">لا توجد نتائج مطابقة. المتقدمون الذين لم يسلموا الاختبار أو لم تسجل لهم درجة لا يدخلون في الترتيب.</td></tr>}</tbody>
            </table></div>
            {compareApplicantIds.length>0 && <div className="table-card" style={{marginTop:16,padding:18,overflowX:'auto'}}>
              <div className="table-title"><div><h3>مقارنة المتقدمين</h3><p>مقارنة النتائج المسجلة فقط؛ لا تمثل توصية آلية بالتعيين.</p></div></div>
              <table className="ranking-table"><thead><tr><th>المعيار</th>{rankedApplicants.filter((p:any)=>compareApplicantIds.includes(p.id)).map((p:any)=><th key={p.id}>{p.full_name}</th>)}</tr></thead>
                <tbody>
                  <tr><td>الوظيفة</td>{rankedApplicants.filter((p:any)=>compareApplicantIds.includes(p.id)).map((p:any)=><td key={p.id}>{p.job_title||'—'}</td>)}</tr>
                  <tr><td>درجة الاختبار</td>{rankedApplicants.filter((p:any)=>compareApplicantIds.includes(p.id)).map((p:any)=><td key={p.id}>{p.total_score??0} / {p.total_points??0}</td>)}</tr>
                  <tr><td>معدل المفاضلة</td>{rankedApplicants.filter((p:any)=>compareApplicantIds.includes(p.id)).map((p:any)=><td key={p.id}><b>{Number(p.scorePercent||0).toFixed(2)}%</b></td>)}</tr>
                  <tr><td>حالة الاختبار</td>{rankedApplicants.filter((p:any)=>compareApplicantIds.includes(p.id)).map((p:any)=><td key={p.id}>{p.attempt_status||'—'}</td>)}</tr>
                  <tr><td>قرار التوظيف</td>{rankedApplicants.filter((p:any)=>compareApplicantIds.includes(p.id)).map((p:any)=><td key={p.id}>{hiringStatusLabels[p.hiring_status]||'جديد'}</td>)}</tr>
                </tbody>
              </table>
            </div>}
            {evaluationApplicant && <div className="table-card" style={{marginTop:18,padding:20}}>
              <div className="table-title"><div><h3>تقييم المتقدم: {evaluationApplicant.full_name}</h3><p>أدخل الدرجات من 0 إلى 100؛ ستُحدّث النتيجة الموزونة بعد الحفظ.</p></div><button className="secondary-btn" type="button" onClick={()=>{setEvaluationApplicant(null);setEvaluationNotice('')}}>إغلاق</button></div>
              <div className="ranking-filters">
                <label>التقييم العملي (0–100)<input type="number" min="0" max="100" value={evaluationDraft.practical_score} onChange={e=>setEvaluationDraft({...evaluationDraft,practical_score:e.target.value})}/></label>
                <label>المقابلة (0–100)<input type="number" min="0" max="100" value={evaluationDraft.interview_score} onChange={e=>setEvaluationDraft({...evaluationDraft,interview_score:e.target.value})}/></label>
                <label>المؤهل (0–100)<input type="number" min="0" max="100" value={evaluationDraft.qualification_score} onChange={e=>setEvaluationDraft({...evaluationDraft,qualification_score:e.target.value})}/></label>
              </div>
              <label style={{display:'block',marginTop:12}}>ملاحظات التقييم<textarea rows={3} value={evaluationDraft.notes} onChange={e=>setEvaluationDraft({...evaluationDraft,notes:e.target.value})}/></label>
              {evaluationNotice&&<p className="setup-note" role="status">{evaluationNotice}</p>}
              <button className="primary-btn" type="button" disabled={evaluationBusy} onClick={saveApplicantEvaluation}>{evaluationBusy?'جارٍ الحفظ...':'حفظ التقييم وتحديث الترتيب'}</button>
            </div>}
            <p className="ranking-disclaimer">ملاحظة: المعدل هنا موزون وفق أوزان كل تخصص (20 تخصصاً). التقييم العملي والمقابلة يبدأان بصفر حتى تُسجّل درجاتهما في سجل التقييم؛ لذلك لا تعتمد قرار التعيين من هذا الترتيب وحده قبل استكمال التقييم البشري.</p>
          </section>}
          {adminView==='overview' && <>

          {dashboardError && <p className="setup-note" role="alert">{dashboardError}</p>}
          <section className="admin-health-panel">
            <div className="table-title"><div><h2>مؤشرات النقص والقصور</h2><p>مراجعة فورية لما يحتاج متابعة داخل ملفات التوظيف</p></div><span className="admin-live-status">{dashboardLoading?'جارٍ التحديث':'بيانات مباشرة'}</span></div>
            <div className="admin-health-grid">
              <article><b>{adminMetrics.missingCv}</b><span>ملفات بلا سيرة ذاتية</span></article>
              <article><b>{adminMetrics.pending}</b><span>إجابات مقالية معلقة</span></article>
              <article><b>{adminMetrics.unanswered}</b><span>أسئلة بلا إجابة</span></article>
              <article><b>{adminMetrics.docs}</b><span>ملفات مرفوعة</span></article>
              <article><b>{adminMetrics.attempts}</b><span>محاولات الاختبار</span></article>
              <article><b>{questionBank.reduce((n:number,m:any)=>n+(m.questions||[]).filter((q:any)=>q.is_active).length,0)}</b><span>أسئلة نشطة</span></article>
            </div>
            <div className="admin-health-note">{adminMetrics.missingCv>0?'توجد ملفات متقدمين ينقصها إرفاق السيرة الذاتية. ':''}{adminMetrics.pending>0?'توجد إجابات مقالية تحتاج إلى تصحيح. ':''}{adminMetrics.unanswered>0?'توجد أسئلة لم يسجل لها جواب، تحقق هل المحاولة مكتملة أم لا. ':''}{adminMetrics.missingCv===0&&adminMetrics.pending===0&&adminMetrics.unanswered===0?'لا توجد نواقص ظاهرة في المؤشرات الحالية.':''}</div>
          </section>
          <section className="stats-grid" id="stats-grid">
            <article><span>إجمالي المتقدمين</span><strong>{dashboardLoading ? '…' : dashboardData?.total_applicants ?? 0}</strong><small>جميع طلبات التوظيف</small></article>
            <article><span>اختبارات مسلّمة</span><strong>{dashboardLoading ? '…' : dashboardData?.completed_tests ?? 0}</strong><small>محاولات تم تسليمها</small></article>
            <article><span>تحتاج تصحيحاً</span><strong>{dashboardLoading ? '…' : dashboardData?.pending_review ?? 0}</strong><small>إجابات مقالية معلقة</small></article>
            <article><span>حالة الربط</span><strong>{dashboardLoading ? '…' : dashboardError ? '!' : 'متصل'}</strong><small>{dashboardError || 'قاعدة البيانات تعمل'}</small></article>
          </section>
          <section className="table-card question-bank" id="question-bank">
            <div className="table-title"><div><h2>إدارة نماذج الاختبارات المتعددة</h2><p>أربعة نماذج مستقلة لكل تخصص، وتوزيع تلقائي متوازن على المتقدمين مع عرض عدد مرات التخصيص لكل نموذج.</p></div><button type="button" disabled={questionBankLoading} onClick={async()=>{setQuestionBankLoading(true);const {data,error}=await supabase!.rpc('get_admin_question_bank');if(error)setQuestionBankError(error.message);else{setQuestionBank(data||[]);setQuestionBankError('')}setQuestionBankLoading(false)}}>{questionBankLoading?'جارٍ التحميل...':'تحديث النماذج'}</button></div>
            {questionBankError && <p className="setup-note">{questionBankError}</p>}
            {questionBankLoading ? <p className="empty-answer">جارٍ تحميل بنك الأسئلة...</p> : questionBank.length ? questionBank.map((model:any,modelIndex:number)=><div className="question-model" key={model.test_id}>
              <h3>النموذج {model.variant_number ? String.fromCharCode(64 + model.variant_number) : modelIndex+1} — {displayText(model.title)} <small>{model.questions?.length||0} سؤال · خُصص لـ {model.assigned_applicants ?? 0} متقدم</small></h3>
              {(model.questions||[]).map((q:any,index:number)=>{
                const draft=questionDrafts[q.id]||{answer:typeof q.correct_answer==='string'?q.correct_answer:JSON.stringify(q.correct_answer??''),rubric:q.grading_rubric||''};
                return <article className="model-question" key={q.id}>
                  <b>{index+1}. {displayText(q.question_text)}</b>
                  {Array.isArray(q.options)&&<ol>{q.options.map((opt:any,i:number)=><li key={typeof opt === 'object' && opt?.id ? opt.id : i}>{displayText(opt)}</li>)}</ol>}
                  <div className="model-answer-editor">
                    <label>الإجابة النموذجية<textarea rows={2} value={draft.answer} onChange={e=>setQuestionDrafts({...questionDrafts,[q.id]:{...draft,answer:e.target.value}})} /></label>
                    {q.requires_manual_grading&&<label>معايير التصحيح والملاحظات<textarea rows={2} value={draft.rubric} onChange={e=>setQuestionDrafts({...questionDrafts,[q.id]:{...draft,rubric:e.target.value}})} placeholder="اكتب عناصر الإجابة والدرجات الجزئية..." /></label>}
                    <button type="button" className="secondary-btn" onClick={async()=>{
                      const answerValue=draft.answer.trim();
                      if(!answerValue){setQuestionBankError('لا يمكن حفظ إجابة نموذجية فارغة.');return;}
                      const {error}=await supabase!.rpc('update_admin_model_answer',{p_question_id:q.id,p_correct_answer:answerValue,p_grading_rubric:draft.rubric});
                      if(error){setQuestionBankError('تعذر حفظ الإجابة: '+error.message);return;}
                      setQuestionBankError('تم حفظ الإجابة النموذجية بنجاح.');
                      const {data}=await supabase!.rpc('get_admin_question_bank');if(data)setQuestionBank(data);
                    }}>حفظ الإجابة النموذجية</button>
                  </div>
                  <small>الدرجة: {q.points} • {q.requires_manual_grading?'مقالي – تصحيح يدوي':'موضوعي'} • {q.is_active?'نشط':'غير نشط'}</small>
                </article>
              })}
            </div>) : <p className="empty-answer">لا توجد نماذج اختبار في قاعدة البيانات.</p>}
          </section>
          <section className="table-card" id="applicants-table">
            <div className="table-title admin-applicant-tools"><div><h2>سجل المتقدمين والملفات</h2><p>{filteredAdminApplicants.length} من أصل {adminApplicants.length} متقدم</p></div><div className="admin-toolbar"><button type="button" className="secondary-btn" aria-expanded={showApplicantSearch} onClick={()=>setShowApplicantSearch(v=>!v)}>بحث</button>{showApplicantSearch&&<input autoFocus aria-label="بحث في جميع ملفات المتقدمين" value={adminSearch} onChange={e=>setAdminSearch(e.target.value)} placeholder="الاسم أو رقم الهاتف أو رقم الملف..." />}<select aria-label="تصفية حسب حالة الاختبار" value={adminStatusFilter} onChange={e=>setAdminStatusFilter(e.target.value)}><option value="all">جميع الملفات</option><option value="completed">مكتمل / مصحح</option><option value="pending_manual_review">غير مصحح — بانتظار المراجعة</option><option value="in_progress">قيد الاختبار</option><option value="not_started">لم يبدأ الاختبار</option>{Object.entries(hiringStatusLabels).map(([value,label])=><option key={value} value={`hiring:${value}`}>التوظيف: {label}</option>)}</select><button type="button" className="secondary-btn" onClick={exportAdminApplicants}>تصدير CSV</button><button type="button" disabled={dashboardLoading} onClick={async()=>{setDashboardLoading(true);const {data,error}=await supabase!.rpc('get_admin_dashboard_data');if(error)setDashboardError(error.message);else{setDashboardData(data);setDashboardError('')}setDashboardLoading(false)}}>{dashboardLoading?'جارٍ التحديث...':'تحديث'}</button></div></div>
            <div className="bulk-applicant-actions">
              <label className="select-all-candidates"><input type="checkbox" checked={filteredAdminApplicants.length>0&&filteredAdminApplicants.every((p:any)=>selectedApplicantIds.includes(p.id))} onChange={e=>setSelectedApplicantIds(e.target.checked?[...new Set([...selectedApplicantIds,...filteredAdminApplicants.map((p:any)=>p.id)])]:selectedApplicantIds.filter(id=>!filteredAdminApplicants.some((p:any)=>p.id===id)))} /> تحديد جميع النتائج الظاهرة</label>
              <span>تم تحديد {selectedApplicantIds.length} متقدم</span>
              <select value={bulkHiringStatus} onChange={e=>setBulkHiringStatus(e.target.value)}><option value="under_review">قيد المراجعة</option><option value="shortlisted">مرشح</option><option value="on_hold">معلّق</option><option value="rejected">مرفوض</option><option value="hired">تم التوظيف</option><option value="new">جديد</option></select>
              <button type="button" className="secondary-btn applicant-open-review-btn" disabled={selectedApplicantIds.length!==1} title={selectedApplicantIds.length===1?'فتح اختبار المتقدم المحدد':'حدد متقدماً واحداً لفتح اختباره'} onClick={()=>{const id=selectedApplicantIds[0];const person=dashboardData?.applicants?.find((x:any)=>x.id===id);if(!person){setDashboardError('تعذر العثور على ملف المتقدم المحدد. حدّث قائمة المتقدمين ثم حاول مجدداً.');return;}setSelectedApplicantId(id);setSelectedAttemptId(person.attempts?.[0]?.id||'');window.setTimeout(()=>document.getElementById('applicant-exam-review')?.scrollIntoView({behavior:'smooth',block:'start'}),220)}}><Search size={16}/> فتح الاختبار</button>
              <button type="button" className="primary-btn" disabled={!selectedApplicantIds.length||bulkActionBusy} onClick={async()=>{
                if(!supabase)return;
                setBulkActionBusy(true);setDashboardError('');
                const results=await Promise.all(selectedApplicantIds.map(id=>supabase!.rpc('update_admin_applicant_decision',{p_applicant_id:id,p_hiring_status:bulkHiringStatus,p_admin_notes:null})));
                const failed=results.filter(r=>r.error);
                const refreshed=await supabase.rpc('get_admin_dashboard_data');
                if(refreshed.error)setDashboardError('تعذر تحديث القائمة: '+refreshed.error.message);
                else setDashboardData(refreshed.data);
                setDashboardError(failed.length?'تعذر تحديث '+failed.length+' من '+selectedApplicantIds.length+' متقدم.':'تم تحديث حالة '+selectedApplicantIds.length+' متقدم بنجاح.');
                if(!failed.length)setSelectedApplicantIds([]);
                setBulkActionBusy(false);
              }}>{bulkActionBusy?'جارٍ تطبيق القرار...':'تطبيق على المحددين'}</button>
            </div>
            <table>
              <thead><tr><th>تحديد</th><th>المتقدم</th><th>الوظيفة</th><th>الدرجة</th><th>حالة الاختبار</th><th>قرار التوظيف</th><th>التاريخ</th><th>الملف</th></tr></thead>
              <tbody>
                {dashboardLoading ? <tr><td colSpan={8} style={{textAlign:"center",padding:28}}>جارٍ تحميل المتقدمين…</td></tr> :
                  filteredAdminApplicants.length ? pagedAdminApplicants.map((applicant: any) => (
                    <tr key={applicant.id}>
                      <td><input aria-label="تحديد المتقدم" type="checkbox" checked={selectedApplicantIds.includes(applicant.id)} onChange={e=>setSelectedApplicantIds(e.target.checked?[...selectedApplicantIds,applicant.id]:selectedApplicantIds.filter(id=>id!==applicant.id))} /></td><td><div style={{display:"flex",flexDirection:"column",alignItems:"flex-start",gap:8}}><div className="person"><span>{applicant.full_name?.slice(0,1) || "؟"}</span>{applicant.full_name}</div><button type="button" className="secondary-btn applicant-open-review-btn" style={{padding:"7px 10px",fontSize:13,whiteSpace:"nowrap"}} onClick={()=>{setSelectedApplicantId(applicant.id);setSelectedAttemptId(applicant.attempts?.[0]?.id||"");window.setTimeout(()=>document.getElementById("applicant-exam-review")?.scrollIntoView({behavior:"smooth",block:"start"}),220)}}><Search size={14}/> فتح الاختبار</button></div></td>
                      <td>{applicant.job_title || "—"}</td>
                      <td>{applicant.total_score ?? "—"} / {applicant.total_points ?? 100}</td>
                      <td><span className={"status " + (applicant.attempt_status === "completed" ? "success" : "review")}>{applicant.attempt_status === "completed" ? "مكتمل" : applicant.attempt_status === "pending_manual_review" ? "بانتظار التصحيح" : applicant.attempt_status === "in_progress" ? "قيد الاختبار" : "لم يبدأ"}</span></td>
                      <td><span className="hiring-status">{hiringStatusLabels[applicant.hiring_status]||'جديد'}</span></td>
                      <td>{new Date(applicant.created_at).toLocaleDateString("ar")}</td>
                      <td><button type="button" className="primary-btn applicant-open-review-btn" onClick={()=>{setSelectedApplicantId(applicant.id);setSelectedAttemptId(applicant.attempts?.[0]?.id||'');window.setTimeout(()=>document.getElementById('applicant-exam-review')?.scrollIntoView({behavior:'smooth',block:'start'}),220)}}><ClipboardCheck size={16}/> فتح الاختبار والتصحيح</button></td>
                    </tr>
                  )) : <tr><td colSpan={7} style={{textAlign:"center",padding:28}}>{dashboardError || (adminApplicants.length ? "لا توجد نتائج تطابق البحث والتصفية." : "لا يوجد متقدمون مسجلون حتى الآن.")}</td></tr>}
              </tbody>
            </table>
            {adminApplicantPageCount > 1 && <div className="admin-applicant-pagination" aria-label="صفحات سجل المتقدمين">
              <button type="button" className="secondary-btn" disabled={adminApplicantsPage <= 1} onClick={() => setAdminApplicantsPage(page => Math.max(1, page - 1))}>السابق</button>
              <span>صفحة {adminApplicantsPage} من {adminApplicantPageCount} — عرض {pagedAdminApplicants.length} من {filteredAdminApplicants.length}</span>
              <button type="button" className="secondary-btn" disabled={adminApplicantsPage >= adminApplicantPageCount} onClick={() => setAdminApplicantsPage(page => Math.min(adminApplicantPageCount, page + 1))}>التالي</button>
            </div>}
          </section>
          {(() => {
            const person = dashboardData?.applicants?.find((x:any)=>x.id===selectedApplicantId);
            if(!person) return null;
            const attempts = person.attempts || [];
            const attempt = attempts.find((x:any)=>x.id===selectedAttemptId) || attempts[0];
            return <section className="table-card applicant-detail" id="selected-applicant-file">
              <div className="table-title applicant-detail-header"><div><h2>الملف الوظيفي الكامل: {person.full_name}</h2><p>الرقم التعريفي: {person.id}</p></div><div className="applicant-file-actions"><button type="button" className="secondary-btn" onClick={()=>{setSelectedAttemptId(attempts[0]?.id||'');document.getElementById('applicant-exam-review')?.scrollIntoView({behavior:'smooth',block:'start'})}}><Search size={16}/> فتح الاختبار</button><button type="button" className="primary-btn applicant-open-review-btn" onClick={()=>{setSelectedAttemptId(attempts[0]?.id||'');document.getElementById('applicant-exam-review')?.scrollIntoView({behavior:'smooth',block:'start'})}}><ClipboardCheck size={16}/> فتح الاختبار والتصحيح</button><button type="button" className="secondary-btn" onClick={()=>{setSelectedApplicantId('');setSelectedAttemptId('')}}>إغلاق الملف ✕</button></div></div>
              <div className="applicant-decision-panel">
                <h3>قرار الموارد البشرية</h3>
                <div className="admin-toolbar">
                  <select id="applicant-hiring-status" defaultValue={person.hiring_status||'new'}><option value="new">جديد</option><option value="under_review">قيد المراجعة</option><option value="shortlisted">مرشح</option><option value="on_hold">معلّق</option><option value="rejected">مرفوض</option><option value="hired">تم التوظيف</option></select>
                  <input id="applicant-admin-notes" defaultValue={person.admin_notes||''} placeholder="ملاحظات المدير وسبب القرار..." />
                  <button type="button" className="primary-btn" onClick={async()=>{
                    const status=(document.getElementById('applicant-hiring-status') as HTMLSelectElement).value;
                    const notes=(document.getElementById('applicant-admin-notes') as HTMLInputElement).value;
                    const {error}=await supabase!.rpc('update_admin_applicant_decision',{p_applicant_id:person.id,p_hiring_status:status,p_admin_notes:notes});
                    if(error){setDashboardError('تعذر حفظ قرار التوظيف: '+error.message);return;}
                    const {data,error:refreshError}=await supabase!.rpc('get_admin_dashboard_data');
                    if(refreshError)setDashboardError(refreshError.message);else{setDashboardData(data);setDashboardError('تم حفظ قرار الموارد البشرية.');}
                  }}>حفظ القرار</button>
                </div>
              </div>
              <div className="applicant-detail-grid">
                {([['رقم الهوية',person.national_id],['الجوال',person.phone],['البريد',person.email],['الوظيفة',person.job_title],['المدينة',person.city],['العنوان',person.address],['الميلاد',person.date_of_birth],['الجنس',person.gender],['الحالة الاجتماعية',person.marital_status],['المؤهل',person.qualification],['التخصص',person.major],['الجامعة',person.university],['سنة التخرج',person.graduation_year],['سنوات الخبرة',person.experience_years],['جهة العمل السابقة',person.previous_employer],['المهارات',person.skills],['اللغات',person.languages],['الراتب المتوقع',person.expected_salary],['المباشرة',person.availability_date],['ملاحظات',person.application_notes]] as any[]).map(([label,value])=><div key={label}><small>{label}</small><strong>{value||'—'}</strong></div>)}
              </div>
              <div className="table-title" id="applicant-exam-review"><div><h2>الاختبار والتصحيح</h2><p>إجمالي المحاولات: {attempts.length} — اختر المحاولة لعرض الأسئلة والإجابات والتصحيح.</p></div></div>
              {attempts.length>0 && <div className="attempt-history-grid">
                {attempts.map((x:any,index:number)=><button key={x.id} type="button" className={attempt?.id===x.id?'attempt-history-card selected':'attempt-history-card'} onClick={()=>setSelectedAttemptId(x.id)}>
                  <span className="attempt-history-top"><b>المحاولة {attempts.length-index}</b><small>{x.status==='completed'?'مكتمل':x.status==='pending_manual_review'?'بانتظار التصحيح':'قيد الاختبار'}</small></span><span className="attempt-history-date">{x.test_title || (x.variant_number ? `النموذج ${String.fromCharCode(64 + x.variant_number)}` : 'نموذج الاختبار')}</span>
                  <strong>{x.total_score??0} / {x.total_points??100}</strong>
                  <span className="attempt-history-date">بدأت: {x.started_at?new Date(x.started_at).toLocaleString('ar'):'غير متاح'}</span>
                  <span className="attempt-history-date">التسليم: {x.submitted_at?new Date(x.submitted_at).toLocaleString('ar'):'لم يسلّم'}</span>
                </button>)}
              </div>}
              {attempt ? <div className="attempt-summary"><span>النموذج: <b>{attempt.test_title || (attempt.variant_number ? `النموذج ${String.fromCharCode(64 + attempt.variant_number)}` : 'غير محدد')}</b></span><span>الحالة: <b>{attempt.status==='completed'?'مكتمل':attempt.status==='pending_manual_review'?'بانتظار التصحيح اليدوي':'قيد الاختبار'}</b></span><span>الدرجة: <b>{attempt.total_score??0} / {attempt.total_points??100}</b></span><span>بداية الاختبار: <b>{attempt.started_at?new Date(attempt.started_at).toLocaleString('ar'):'—'}</b></span><span>الموعد النهائي: <b>{attempt.deadline_at?new Date(attempt.deadline_at).toLocaleString('ar'):'—'}</b></span><span>التسليم: <b>{attempt.submitted_at?new Date(attempt.submitted_at).toLocaleString('ar'): 'لم يسلّم'}</b></span><span>عدد الأسئلة: <b>{(attempt.responses||[]).length}</b></span></div> : <p className="empty-answer">لا توجد محاولة اختبار لهذا المتقدم.</p>}
              {attempt?.submitted_at && <div className="candidate-share-panel"><div><b>مشاركة تقرير التصحيح مع المتقدم</b><small>يُتاح التقرير بعد اكتمال التصحيح اليدوي واعتماد الدرجة النهائية.</small></div><button type="button" className="primary-btn" disabled={attempt.status!=='completed'} onClick={async()=>{
                const shareWindow=window.open('about:blank','_blank')
                setShareNotice('جارٍ تجهيز رابط التقرير...')
                const {data,error}=await supabase!.rpc('get_admin_candidate_review_token',{p_attempt_id:attempt.id})
                if(error||!data){if(shareWindow)shareWindow.close();setShareNotice('تعذر إنشاء رابط التقرير: '+(error?.message||''));return}
                const url=window.location.origin+'/?review='+data
                try{await navigator.clipboard.writeText(url);setShareNotice('تم نسخ رابط تقرير المتقدم.') }
                catch{window.prompt('انسخ رابط تقرير المتقدم:',url);setShareNotice('تم تجهيز رابط التقرير للمشاركة.')}
                if(shareWindow)shareWindow.location.href='https://wa.me/?text='+encodeURIComponent('مرحباً، هذا رابط تقرير إجاباتك وتصحيح الاختبار لدى شركة ألوان الكناري للصناعات الغذائية: '+url)
                else setShareNotice('تم نسخ الرابط. الصقه في محادثة واتساب مع المتقدم.')
              }}>مشاركة التقرير مع المتقدم</button>{shareNotice&&<p role="status">{shareNotice}</p>}</div>}
              {attempt?.submitted_at && <div className="report-export-panel">
                <div className="report-export-heading"><b>إصدار وطباعة تقرير الاختبار</b><small>اختر نسخة المتقدم أو نسخة المدير المباشر، ثم حدد صيغة الإخراج.</small></div>
                <div className="report-export-actions">
                  <button type="button" className="primary-btn" onClick={()=>{const html=buildAttemptReport(person,attempt,false);if(!openPrintDocument(html)){setDashboardError('اسمح بفتح النوافذ المنبثقة لطباعة التقرير.');return;}}}>طباعة / حفظ PDF للمتقدم</button>
                  <button type="button" className="secondary-btn" onClick={()=>{const html=buildAttemptReport(person,attempt,false);const blob=new Blob(['\ufeff',html],{type:'application/msword;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='تقرير-اختبار-'+(person.full_name||'المتقدم')+'.doc';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)}}>تنزيل Word للمتقدم</button>
                  <button type="button" className="primary-btn" onClick={()=>{const html=buildAttemptReport(person,attempt,true);if(!openPrintDocument(html)){setDashboardError('اسمح بفتح النوافذ المنبثقة لطباعة التقرير.');return;}}}>طباعة / PDF للمدير المباشر</button>
                  <button type="button" className="secondary-btn" onClick={()=>{const html=buildAttemptReport(person,attempt,true);const blob=new Blob(['\ufeff',html],{type:'application/msword;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='تقرير-للمدير-'+(person.full_name||'المتقدم')+'.doc';a.click();URL.revokeObjectURL(url)}}>تنزيل Word للمدير</button>
                </div>
                <p>نسخة المدير تتضمن ملخص الموارد البشرية ومعايير التصحيح. نسخة المتقدم لا تتضمن الملاحظات الإدارية الداخلية.</p>
              </div>}
              <div className="answers-list">{(attempt?.responses||[]).length ? attempt.responses.map((answer:any,index:number)=>{
                const draft=reviewDrafts[answer.id]||{score:String(answer.awarded_points??0),feedback:answer.reviewer_feedback||''};
                const manual=answer.requires_manual_grading===true;
                return <article key={answer.id||index}>
                  <strong>{index+1}. {answer.question_text||'السؤال'}</strong>
                  <p><b>نوع السؤال:</b> {answer.question_type==='essay'?'مقالي':answer.question_type==='objective'?'موضوعي':answer.question_type||'—'} · <b>الدرجة الكاملة:</b> {answer.question_points??0}</p>
                  {Array.isArray(answer.options)&&answer.options.length>0&&<p><b>خيارات السؤال:</b> {answer.options.map((option:any,i:number)=>`${i+1}) ${typeof option==='string'?option:JSON.stringify(option)}`).join(' | ')}</p>}
                  <p><b>إجابة المتقدم:</b> {answer.id ? (typeof answer.answer==='string'?answer.answer:JSON.stringify(answer.answer??'—')) : 'لم يقدم إجابة عن هذا السؤال'}</p>
                  <p><b>الإجابة الصحيحة / النموذجية:</b> {typeof answer.correct_answer==='string'?answer.correct_answer:JSON.stringify(answer.correct_answer??'—')}</p>
                  {answer.grading_rubric&&<p><b>معايير التصحيح:</b> {answer.grading_rubric}</p>}
                  {answer.time_spent_seconds!=null&&<p><b>الوقت المستغرق:</b> {Math.floor(answer.time_spent_seconds/60)} دقيقة و{answer.time_spent_seconds%60} ثانية</p>}
                  <div className="answer-result-row">
                    <span className={manual?'answer-pending':answer.is_correct===true?'answer-correct':answer.is_correct===false?'answer-wrong':'answer-pending'}>{manual?(answer.grading_status==='graded'?'تم التصحيح اليدوي':'بانتظار التصحيح اليدوي'):answer.is_correct===true?'إجابة صحيحة':answer.is_correct===false?'إجابة خاطئة':'لم تُصحح'}</span>
                    <span>درجة السؤال: <b>{answer.question_points??0}</b></span>
                    <span>الدرجة المكتسبة: <b>{answer.awarded_points??0}</b></span>
                  </div>
                  {answer.reviewer_feedback && <p><b>ملاحظة المصحح:</b> {answer.reviewer_feedback}</p>}
                  {manual && <div className="manual-review">
                    <label>درجة المتقدم (من {answer.question_points})<input type="number" min="0" max={answer.question_points} step="0.5" value={draft.score} onChange={e=>setReviewDrafts({...reviewDrafts,[answer.id]:{...draft,score:e.target.value}})} /></label>
                    <label>ملاحظات المصحح<textarea rows={2} value={draft.feedback} onChange={e=>setReviewDrafts({...reviewDrafts,[answer.id]:{...draft,feedback:e.target.value}})} /></label>
                    <button type="button" className="secondary-btn" onClick={async()=>{
                      const score=Number(draft.score);
                      if(!Number.isFinite(score)||score<0||score>Number(answer.question_points)){setDashboardError('الدرجة المدخلة خارج نطاق درجة السؤال.');return;}
                      const {error}=await supabase!.rpc('review_test_response',{p_response_id:answer.id,p_awarded_points:score,p_feedback:draft.feedback});
                      if(error){setDashboardError('تعذر حفظ التصحيح: '+error.message);return;}
                      const {data,error:refreshError}=await supabase!.rpc('get_admin_dashboard_data');
                      if(refreshError)setDashboardError(refreshError.message);else{setDashboardData(data);setDashboardError('تم حفظ التصحيح وتحديث الدرجة النهائية.');}
                    }}>حفظ التصحيح</button>
                  </div>}
                </article>
              }) : <p className="empty-answer">لا توجد إجابات محفوظة في هذه المحاولة.</p>}</div>
              <div className="table-title"><div><h2>المستندات والملفات</h2><p>{person.documents?.length||0} ملف محفوظ</p></div></div>
              <div className="document-list">
                {(person.documents||[]).map((doc:any)=><div key={doc.id}><span><b>{({cv:'السيرة الذاتية',national_id:'الهوية',qualification:'المؤهل',experience:'شهادة خبرة',clearance:'إخلاء طرف',courses:'الدورات',photo:'الصورة الشخصية',other:'مرفق إضافي'} as any)[doc.document_type]||doc.document_type}</b><small>{doc.file_name}</small></span><div className="document-actions"><button type="button" className="secondary-btn" onClick={async()=>{const {data,error}=await supabase!.storage.from('applicant-files').createSignedUrl(doc.file_path,600,{download:doc.file_name});if(error||!data?.signedUrl){setDashboardError('تعذر تنزيل المستند: '+(error?.message||''));return;}const link=document.createElement('a');link.href=data.signedUrl;link.download=doc.file_name;link.click()}}>تنزيل الملف</button><button type="button" className="secondary-btn" onClick={async()=>{const w=window.open('about:blank','_blank');if(!w){setDashboardError('اسمح بفتح النوافذ المنبثقة لعرض المستند وطباعته.');return;}w.document.write('<p style="font-family:Arial;direction:rtl;text-align:center;padding:30px">جارٍ تجهيز المستند...</p>');const {data,error}=await supabase!.storage.from('applicant-files').createSignedUrl(doc.file_path,600);if(error||!data?.signedUrl){w.close();setDashboardError('تعذر فتح المستند للطباعة: '+(error?.message||''));return;}w.location.href=data.signedUrl;}}>فتح / طباعة</button></div></div>)}
              </div>
              <div className="admin-upload">
                <label>إضافة ملف إلى ملف المتقدم
                  <select id="admin-document-type"><option value="cv">السيرة الذاتية</option><option value="national_id">الهوية</option><option value="qualification">المؤهل</option><option value="experience">شهادة خبرة</option><option value="clearance">إخلاء طرف</option><option value="courses">دورات</option><option value="photo">صورة شخصية</option><option value="other">مرفق آخر</option></select>
                  <input type="file" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp" disabled={adminFileBusy} onChange={async e=>{
                    const file=e.target.files?.[0]; if(!file)return;
                    if(file.size>10*1024*1024){setDashboardError('حجم الملف أكبر من 10 ميجابايت.');e.target.value='';return;}
                    setAdminFileBusy(true);setDashboardError('');
                    try{
                      const type=(document.getElementById('admin-document-type') as HTMLSelectElement)?.value||'other';
                      const path=`applicants/${person.id}/${crypto.randomUUID()}-${file.name.replace(/[^\\p{L}\\p{N}._-]/gu,'_')}`;
                      const {error:uploadError}=await supabase!.storage.from('applicant-files').upload(path,file,{upsert:false,contentType:file.type});
                      if(uploadError)throw uploadError;
                      const {error:saveError}=await supabase!.rpc('save_applicant_documents',{p_applicant_id:person.id,p_documents:[{document_type:type,file_name:file.name,file_path:path,mime_type:file.type,size_bytes:file.size}]});
                      if(saveError)throw saveError;
                      const {data,error}=await supabase!.rpc('get_admin_dashboard_data');if(error)throw error;
                      setDashboardData(data);setDashboardError('تم رفع الملف وربطه بملف المتقدم بنجاح.');
                    }catch(err){setDashboardError('تعذر رفع الملف: '+(err instanceof Error?err.message:'خطأ غير معروف'));}
                    finally{setAdminFileBusy(false);e.target.value='';}
                  }} />
                </label>
                {adminFileBusy&&<small>جارٍ رفع الملف وحفظه...</small>}
              </div>
            </section>
          })()}
          </> }
        </main>
      </div>
    )
  }

  if (window.location.pathname === '/employee-leave') return <LeaveManagement mode="employee" />
  if (window.location.pathname === '/leave-approvals') return <LeaveManagement mode="admin" />

  if (screen === 'link') {
    const whatsappMessage = encodeURIComponent(`مرحباً، هذا رابط الاختبار الوظيفي الخاص بك لدى شركة ألوان الكناري للصناعات الغذائية: ${testLink}`)
    return (
      <div className="result-shell" dir="rtl">
        <ScreenNavigation onBack={() => { window.history.pushState({}, '', '/'); setScreen('home') }} onHome={() => { window.history.pushState({}, '', '/'); setScreen('home') }} onExit={() => { window.history.pushState({}, '', '/'); setScreen('home') }} />
        <div className="result-card">
          <div className="result-icon"><CheckCircle2 size={38} /></div>
          <span className="eyebrow">تم إنشاء رابط الاختبار</span>
          <h1>رابطك الفردي جاهز</h1>
          <p>تم نسخ الرابط تلقائياً. يمكنك إرساله عبر واتساب أو نسخه ومشاركته مع المتقدم.</p>
          <label>رابط الاختبار<input readOnly value={testLink} onFocus={(event) => event.currentTarget.select()} /></label>
          <button className="primary-btn" type="button" onClick={() => navigator.clipboard?.writeText(testLink)}>نسخ الرابط</button>
          <button className="secondary-btn" type="button" onClick={() => window.open(`https://wa.me/?text=${whatsappMessage}`, '_blank', 'noopener,noreferrer')}>إرسال الرابط عبر واتساب</button>
          <button className="secondary-btn" type="button" onClick={() => { const token = new URLSearchParams(window.location.search).get('token'); if (token) void loadExamByToken(token); }}>بدء الاختبار الآن</button>
        </div>
      </div>
    )
  }

  if (screen === 'result') {
    return (
      <div className="app-shell result-shell" dir="rtl">
        <ScreenNavigation onBack={() => { window.history.pushState({}, '', '/'); setScreen('home') }} onHome={() => { window.history.pushState({}, '', '/'); setScreen('home') }} onExit={() => { window.history.pushState({}, '', '/'); setScreen('home') }} />
        <div className="result-card">
          <div className="result-icon"><CheckCircle2 size={38} /></div>
          <span className="eyebrow">تم تسليم الاختبار</span>
          <h1>شكراً لك يا {name}</h1>
          <p>تم حفظ إجاباتك في قاعدة البيانات، وأصبح طلبك ونتيجتك متاحين لقسم الموارد البشرية داخل المنصة. إذا وجدت إجابات مقالية فستُستكمل درجتها بعد المراجعة.</p>
          <section className="candidate-score-grid" aria-live="polite">
            <article><small>{finalResultPending ? 'الدرجة الأولية للأسئلة الموضوعية' : 'درجتك'}</small><strong>{finalObjectiveScore} / {finalObjectiveTotal}</strong></article>
            <article><small>النسبة الموضوعية</small><strong>{finalObjectiveTotal > 0 ? ((finalObjectiveScore / finalObjectiveTotal) * 100).toFixed(2) : '0.00'}%</strong></article>
            <article><small>{finalResultPending ? 'حالة التقدير' : 'التقدير'}</small><strong>{finalResultPending ? 'مؤقت — بانتظار المقال' : (finalResultGrade || 'تم التصحيح')}</strong></article>
          </section>
          {finalResultPending && <p className="candidate-pending-review">هذه نتيجة أولية للأسئلة الموضوعية فقط. لا يصدر التقدير النهائي إلا بعد تصحيح الأسئلة المقالية واعتماد النتيجة.</p>}
          <section className="candidate-feedback-card"><h2>طلب إعادة الاختبار</h2><p>لا يمكن إعادة الاختبار تلقائياً. أرسل طلباً رسمياً موضحاً السبب، وستراجعه إدارة الموارد البشرية وتقرر الموافقة أو الرفض.</p><label className="feedback-check"><input type="checkbox" checked={retakeRequested} onChange={e=>setRetakeRequested(e.target.checked)} /> أرغب في تقديم طلب إعادة الاختبار</label>{retakeRequested && <><label>سبب طلب إعادة الاختبار<textarea rows={3} value={retakeReason} onChange={e=>setRetakeReason(e.target.value)} minLength={10} placeholder="اكتب سبب طلب الإعادة بالتفصيل..." /></label>{retakeNotice&&<p className="setup-note" role="status">{retakeNotice}</p>}<button className="secondary-btn" type="button" disabled={retakeBusy} onClick={async()=>{if(!supabase||!testToken){setRetakeNotice('تعذر التحقق من رابط الاختبار.');return}if(retakeReason.trim().length<10){setRetakeNotice('يرجى كتابة سبب واضح لا يقل عن 10 أحرف.');return}setRetakeBusy(true);const {data,error}=await supabase.rpc('request_candidate_exam_retake',{p_token:testToken,p_reason:retakeReason.trim()});setRetakeBusy(false);setRetakeNotice(error?'تعذر إرسال الطلب: '+error.message:(data?.message||'تم إرسال الطلب إلى الإدارة.'));if(!error)setRetakeStatus({status:'pending'});}}>إرسال طلب رسمي إلى الإدارة</button></>}</section>
          <section className="candidate-feedback-card">
            <h2>شاركنا رأيك لتطوير منصة التوظيف</h2>
            <p>رأيك يساعدنا على تحسين تجربة المتقدمين. إجابتك اختيارية ولا تؤثر في نتيجة الاختبار أو قرار التوظيف.</p>
            <label>تقييم تجربتك<select value={feedbackRating} onChange={e=>setFeedbackRating(e.target.value)}><option value="5">ممتازة جداً</option><option value="4">جيدة</option><option value="3">متوسطة</option><option value="2">ضعيفة</option><option value="1">صعبة جداً</option></select></label>
            <label>ما الصعوبات التي واجهتك أثناء التسجيل أو الاختبار؟<textarea rows={3} value={feedbackDifficulty} onChange={e=>setFeedbackDifficulty(e.target.value)} placeholder="مثلاً: بطء الصفحة، صعوبة رفع الملفات، وضوح الأسئلة..." /></label>
            <label>هل واجهت معوقات أو مشكلات تقنية؟<textarea rows={3} value={feedbackObstacles} onChange={e=>setFeedbackObstacles(e.target.value)} placeholder="اكتب المشكلة ومتى ظهرت..." /></label>
            <fieldset><legend>ما المميزات التي استفدت منها؟</legend>{['سهولة التسجيل','وضوح تعليمات الاختبار','تنوع الأسئلة','الوقت الظاهر للاختبار','إمكانية معرفة النتيجة ومراجعة الإجابات','رفع السيرة الذاتية والمستندات','سهولة استخدام الجوال'].map(item=><label className="feedback-check" key={item}><input type="checkbox" checked={feedbackFeatures.includes(item)} onChange={e=>setFeedbackFeatures(old=>e.target.checked?[...old,item]:old.filter(x=>x!==item))}/>{item}</label>)}</fieldset>
            <label>اقتراحاتك لتطوير المنصة<textarea rows={4} value={feedbackSuggestions} onChange={e=>setFeedbackSuggestions(e.target.value)} placeholder="ما الذي تقترح إضافته أو تغييره؟" /></label>
            <label>ملاحظات أخرى (اختياري)<textarea rows={2} value={feedbackNotes} onChange={e=>setFeedbackNotes(e.target.value)} /></label>
            {feedbackNotice&&<p className="setup-note" role="status">{feedbackNotice}</p>}
            <button className="primary-btn" type="button" disabled={feedbackBusy} onClick={async()=>{
              if(!supabase){setFeedbackNotice('تعذر الاتصال حالياً. حاول لاحقاً.');return;}
              setFeedbackBusy(true);setFeedbackNotice('');
              const {error}=await supabase.from('candidate_platform_feedback').insert({feedback_type:'general',specialty_label:position.trim()||profile.major.trim()||null,experience_rating:Number(feedbackRating),difficulties:feedbackDifficulty.trim()||null,obstacles:feedbackObstacles.trim()||null,useful_features:feedbackFeatures,suggestions:feedbackSuggestions.trim()||null,additional_notes:feedbackNotes.trim()||null});
              setFeedbackBusy(false);
              if(error)setFeedbackNotice('تعذر إرسال رأيك: '+error.message);
              else{setFeedbackNotice('شكراً لك، تم استلام رأيك بنجاح.');setFeedbackDifficulty('');setFeedbackObstacles('');setFeedbackFeatures([]);setFeedbackSuggestions('');setFeedbackNotes('');}
            }}>{feedbackBusy?'جارٍ إرسال الرأي...':'إرسال رأيي ومقترحاتي'}</button>
          </section>
          <div className="score-box"><span>الدرجة الآلية الأولية</span><strong>{objectiveScore}<small> / {finalObjectiveTotal} نقطة</small></strong><p>النسبة المئوية: {finalObjectiveTotal ? Math.round((objectiveScore / finalObjectiveTotal) * 10000) / 100 : 0}%</p></div>
          <p>سيظهر تقريرك التفصيلي بعد اكتمال أي تصحيح يدوي واعتماد النتيجة. احتفظ برابط الاختبار للعودة إلى تقريرك.</p>
          <button className="primary-btn" type="button" onClick={()=>void loadCandidateReview(testToken)}>عرض تقرير الإجابات والتصحيح</button>
          {retakeStatus?.status === 'pending' && <div className="platform-public-announcement" role="status"><b>إشعار: طلب إعادة الاختبار قيد المراجعة.</b><p>ستظهر نتيجة قرار الإدارة هنا تلقائياً دون الحاجة إلى إرسال طلب جديد.</p></div>}
          {retakeStatus?.status === 'approved' && retakeStatus?.new_access_token && <div className="platform-public-announcement" role="status"><b>تمت الموافقة على طلب إعادة الاختبار.</b><p>أصدرت الإدارة رابطاً جديداً صالحاً لمدة 7 أيام.</p><a className="candidate-enter-link" href={'/?token='+retakeStatus.new_access_token}>ابدأ الاختبار المعتمد الآن</a></div>}
          {retakeStatus?.status === 'rejected' && <div className="platform-public-announcement" role="status"><b>تم رفض طلب إعادة الاختبار.</b><p>يمكنك التواصل مع إدارة الموارد البشرية للاستفسار.</p></div>}
          {retakeStatusLoading && <p className="ranking-disclaimer">جارٍ التحقق من حالة طلب إعادة الاختبار...</p>}
        </div>
      </div>
    )
  }

  if (screen === 'candidateReview') {
    const responses = candidateReview?.responses || []
    const isReady = candidateReview?.status === 'completed'
    return (
      <div className="app-shell result-shell candidate-review-shell" dir="rtl">
        <ScreenNavigation onBack={() => { setScreen('result') }} onHome={() => { window.history.pushState({}, '', '/'); setScreen('home') }} onExit={() => { window.history.pushState({}, '', '/'); setScreen('home') }} />
        <main className="candidate-review-card">
          <div className="result-icon"><FileText size={38} /></div>
          <span className="eyebrow">تقرير الاختبار الرسمي</span>
          <h1>مراجعة إجابات المتقدم</h1>
          <section className="candidate-feedback-card"><h2>طلب إعادة الاختبار</h2><p>إعادة الاختبار لا تتم تلقائياً. أرسل طلباً رسمياً مع توضيح السبب إلى إدارة الموارد البشرية للمراجعة والقرار.</p><label className="feedback-check"><input type="checkbox" checked={retakeRequested} onChange={e=>setRetakeRequested(e.target.checked)} /> أرغب في تقديم طلب إعادة الاختبار</label>{retakeRequested && <><label>سبب طلب الإعادة<textarea rows={3} value={retakeReason} onChange={e=>setRetakeReason(e.target.value)} minLength={10} placeholder="اكتب سبب طلب الإعادة بالتفصيل..." /></label>{retakeNotice&&<p className="setup-note" role="status">{retakeNotice}</p>}<button className="secondary-btn" type="button" disabled={retakeBusy} onClick={async()=>{if(!supabase||!testToken){setRetakeNotice('تعذر التحقق من رابط التقرير.');return}if(retakeReason.trim().length<10){setRetakeNotice('يرجى كتابة سبب واضح لا يقل عن 10 أحرف.');return}setRetakeBusy(true);const {data,error}=await supabase.rpc('request_candidate_exam_retake',{p_token:testToken,p_reason:retakeReason.trim()});setRetakeBusy(false);setRetakeNotice(error?'تعذر إرسال الطلب: '+error.message:(data?.message||'تم إرسال الطلب إلى الإدارة.'));if(!error)setRetakeStatus({status:'pending'});}}>إرسال طلب رسمي إلى الإدارة</button></>}</section>
          {retakeStatus?.status === 'pending' && <div className="platform-public-announcement" role="status"><b>إشعار: طلب إعادة الاختبار قيد المراجعة.</b><p>ستظهر نتيجة قرار الإدارة هنا تلقائياً.</p></div>}
          {retakeStatus?.status === 'approved' && retakeStatus?.new_access_token && <div className="platform-public-announcement" role="status"><b>تمت الموافقة على طلب إعادة الاختبار.</b><p>أصدرت الإدارة رابطاً جديداً صالحاً لمدة 7 أيام.</p><a className="candidate-enter-link" href={'/?token='+retakeStatus.new_access_token}>ابدأ الاختبار المعتمد الآن</a></div>}
          {retakeStatus?.status === 'rejected' && <div className="platform-public-announcement" role="status"><b>تم رفض طلب إعادة الاختبار.</b><p>يمكنك التواصل مع إدارة الموارد البشرية للاستفسار.</p></div>}
          {candidateReviewLoading && <p>جارٍ تحميل التقرير...</p>}
          {candidateReviewError && <p className="setup-note" role="alert">{candidateReviewError}</p>}
          {!candidateReviewLoading && candidateReview && (isReady ? <>
            <p>المتقدم: <b>{candidateReview.candidate_name}</b> · الوظيفة: <b>{candidateReview.job_title}</b></p>
            <div className="candidate-score-grid">
              <article><small>الدرجة النهائية</small><strong>{candidateReview.total_score} / {candidateReview.total_points}</strong></article>
              <article><small>النسبة المئوية</small><strong>{candidateReview.percentage}%</strong></article>
              <article><small>التقدير</small><strong>{candidateReview.grade || '—'}</strong></article>
              <article><small>عدد الأسئلة</small><strong>{responses.length}</strong></article>
            </div>
            <p className="candidate-fairness-note">يحق لك الاطلاع على إجابتك، والإجابة الصحيحة، والدرجة، وملاحظة المصحح لكل سؤال.</p>
            <div className="candidate-response-list">
              {responses.map((answer:any,index:number)=><article key={index}>
                <div className="candidate-question-heading"><b>السؤال {index+1}: {answer.question_text}</b><span className={answer.is_correct===true?'answer-correct':answer.is_correct===false?'answer-wrong':'answer-pending'}>{answer.is_correct===true?'صحيح':answer.is_correct===false?'غير صحيح':'تم تقييم الإجابة'}</span></div>
                {Array.isArray(answer.options)&&<p><b>الخيارات:</b> {answer.options.map((option:any,i:number)=>(i+1)+') '+(typeof option==='string'?option:JSON.stringify(option))).join(' · ')}</p>}
                <p><b>إجابتك:</b> {answer.answer==null||answer.answer===''?'لم تُسجل إجابة':typeof answer.answer==='string'?answer.answer:JSON.stringify(answer.answer)}</p>
                <p><b>الإجابة الصحيحة / النموذجية:</b> {typeof answer.correct_answer==='string'?answer.correct_answer:JSON.stringify(answer.correct_answer??'—')}</p>
                <div className="candidate-points"><span>درجتك: <b>{answer.awarded_points??0}</b></span><span>من: <b>{answer.question_points??0}</b></span></div>
                {answer.reviewer_feedback&&<p className="candidate-feedback"><b>ملاحظة المصحح:</b> {answer.reviewer_feedback}</p>}
              </article>)}
            </div>
          </> : <div className="candidate-pending-review"><h2>تم استلام اختبارك بنجاح</h2><p>{candidateReview.message || 'تقرير الإجابات سيظهر بعد انتهاء التصحيح اليدوي واعتماد النتيجة.'}</p>{candidateReview.objective_total_points !== undefined && <div className="candidate-score-grid"><article><small>الدرجة الموضوعية الأولية</small><strong>{candidateReview.objective_score} / {candidateReview.objective_total_points}</strong></article><article><small>النسبة الأولية</small><strong>{candidateReview.objective_percentage}%</strong></article><article><small>التقدير الأولي</small><strong>{candidateReview.objective_grade}</strong></article></div>}<p>التقدير النهائي لا يصدر إلا بعد اكتمال تصحيح الأسئلة المقالية.</p><p>يرجى الاحتفاظ بهذا الرابط والعودة إليه لاحقاً.</p></div>)}
          <button className="secondary-btn" type="button" onClick={()=>{window.location.href='/'}}>العودة إلى واجهة الشركة</button>
        </main>
      </div>
    )
  }
  if (screen === 'exam') {
    const question = testQuestions[current]
    const normalizedPosition = position.trim().toLowerCase()
    const welcomeBySpecialty: Array<{ match: RegExp; message: string }> = [
      { match: /محاسب تكاليف|cost accountant/i, message: 'نرحب بك في اختبار محاسبة التكاليف. نريد التعرف على قدرتك على تحليل عناصر التكلفة، ومتابعة المصروفات، واحتساب تكلفة الإنتاج، وقراءة الانحرافات بما يدعم قرارات الإدارة. أجب بدقة، واستند إلى فهمك العملي، وأظهر قدرتك على تحويل الأرقام إلى معلومات مفيدة.' },
      { match: /محاسب مبيعات|sales accountant/i, message: 'أهلاً بك في اختبار محاسبة المبيعات. يركز هذا التقييم على فهمك للفواتير، والتحصيلات، والمرتجعات، ومطابقة الحسابات، ودقة تسجيل العمليات. تعامل مع كل سؤال باهتمام، وأظهر حرصك على صحة البيانات وسلامة الإجراءات.' },
      { match: /مدقق مالي|مراجع مالي|financial auditor/i, message: 'مرحباً بك في اختبار التدقيق المالي. هذه فرصتك لإبراز مهاراتك في فحص السجلات، والتحقق من المستندات، واكتشاف الأخطاء والمخاطر، والالتزام بالضوابط. اقرأ بعين المدقق، وحافظ على الموضوعية والدقة في إجاباتك.' },
      { match: /محاسب|accountant/i, message: 'أهلاً بك في الاختبار المحاسبي. نرغب في التعرف على تمكنك من القيود اليومية، والتسويات، وإعداد التقارير، ومبادئ الرقابة على الحسابات. ركّز في تفاصيل المسائل، ووازن بين الدقة وسرعة الإنجاز، وثق بمعرفتك.' },
      { match: /مراقب جودة|مراقبة جودة|quality inspector|quality controller/i, message: 'نرحب بك في اختبار مراقبة الجودة للصناعات الغذائية. سيمنحك هذا التقييم فرصة لإظهار قدرتك على فحص المواد والمنتجات، ومتابعة نقاط الرقابة، وتوثيق الملاحظات، والتعامل مع حالات عدم المطابقة. الدقة والانتباه للتفاصيل أساس هذا الدور؛ نتمنى لك التوفيق.' },
      { match: /أخصائي جودة|اخصائي جودة|quality specialist/i, message: 'أهلاً بك في اختبار أخصائي الجودة. نهدف إلى قياس فهمك لأنظمة الجودة، والإجراءات التصحيحية والوقائية، وتحليل أسباب المشكلات، ومتابعة التحسين المستمر. أجب بمنهجية ووضوح، وأظهر كيف تسهم الجودة في حماية المنتج وثقة المستهلك.' },
      { match: /مهندس تصنيع غذائي|food manufacturing engineer/i, message: 'مرحباً بك في اختبار هندسة التصنيع الغذائي. نركز على فهمك لخطوط الإنتاج، وكفاءة العمليات، وضبط ظروف التشغيل، وتقليل الفاقد، وتحسين الأداء مع المحافظة على سلامة المنتج. حلّل الأسئلة بعقلية هندسية، وأظهر قدرتك على الربط بين النظرية والتطبيق.' },
      { match: /مهندس غذائي|food engineer/i, message: 'أهلاً بك في اختبار الهندسة الغذائية. نريد التعرف على معرفتك بعمليات تصنيع الغذاء، وخصائص المواد الخام، وسلامة المنتج، وكفاءة التشغيل. اقرأ الأسئلة بهدوء، واستحضر التطبيقات العملية، وأظهر قدرتك على إيجاد حلول فنية مناسبة.' },
      { match: /كيميائي أغذية|كيميائي غذائي|food chemist/i, message: 'نرحب بك في الاختبار التخصصي لكيمياء الأغذية. يركز التقييم على فهمك لتركيب الغذاء، وخواصه الكيميائية، والتحاليل والاختبارات، ومؤشرات الجودة والسلامة. انتبه إلى الوحدات والنتائج والتفاصيل العلمية، وأجب وفق أساس علمي واضح.' },
      { match: /حارس بوابة أمنية|حارس بوابة|حارس أمني|حارس امن|security guard/i, message: 'أهلاً بك في اختبار الحارس الأمني. يقيّم الاختبار قدرتك على ضبط الدخول والخروج، والتحقق من التصاريح، وحماية الأفراد والممتلكات، والتعامل المهني مع البلاغات والطوارئ، وكتابة تقارير الوقائع بدقة مع الالتزام بالتعليمات.' },
      { match: /أمن صناعي|امن صناعي|industrial security/i, message: 'مرحباً بك في اختبار الأمن الصناعي. يركّز التقييم على تحديد مخاطر بيئة المصنع، ومنع الحوادث، ومراقبة اشتراطات السلامة، والاستجابة للطوارئ والإخلاء، والتحقيق الأولي في الوقائع والإبلاغ عنها وفق الإجراءات المعتمدة.' },
      { match: /تقنية معلومات|تقنية المعلومات|شبكات|مسؤول شبكات|فني شبكات|دعم فني حاسوب|دعم تقني|it specialist|network engineer|network technician|it support|systems administrator/i, message: 'مرحباً بك في اختبار تقنية المعلومات والشبكات. يقيّم الاختبار مهارات إدارة الشبكات والأنظمة، وتشخيص الأعطال، وأمن المعلومات، وحماية البيانات، وإدارة البنية التحتية التقنية.' },
      { match: /أخصائي تصنيع غذائي|اخصائي تصنيع غذائي|food technologist/i, message: 'مرحباً بك في اختبار أخصائي التصنيع الغذائي. نرغب في تقييم فهمك لمراحل تجهيز وتصنيع المنتجات، والتعبئة والتخزين، وضبط الجودة، وسلامة الغذاء. أظهر معرفتك بالتطبيقات العملية وحرصك على إنتاج غذاء آمن ومتوافق مع المواصفات.' },
    ]
    const matchedWelcome = welcomeBySpecialty.find(item => item.match.test(normalizedPosition))
    const specialtyWelcome = matchedWelcome?.message || 'أهلاً بك في اختبارك الوظيفي لدى شركة ألوان الكناري للصناعات الغذائية. صُممت الأسئلة للتعرف على معارفك ومهاراتك المرتبطة بالتخصص والوظيفة. اقرأ كل سؤال بعناية، وأجب بصدق وتركيز، وأظهر أفضل ما لديك. نتمنى لك التوفيق والنجاح.'
    const examWelcomeMessage = `أهلاً بك ${name.trim() || 'عزيزي المتقدم'}، المتقدم لوظيفة ${position}. ${specialtyWelcome}`

    if (!question) return <div className="result-shell" dir="rtl"><div className="result-card"><h1>جارٍ تحميل الاختبار</h1><p>يرجى الانتظار أو إعادة فتح رابط الاختبار.</p></div></div>
    return (
      <div className="exam-shell" dir="rtl" onContextMenu={(event)=>event.preventDefault()} onCopy={(event)=>event.preventDefault()} onCut={(event)=>event.preventDefault()} onPaste={(event)=>{event.preventDefault();setExamError('اللصق غير مسموح. اكتب إجابتك بنفسك.')}}>
        <header className="exam-header">
          <div className="exam-official-letterhead"><img className="company-logo exam-logo" src={COMPANY_LOGO_DATA_URI} alt="شعار شركة ألوان الكناري للصناعات الغذائية" /><div><strong>{platformSettings.company_name}</strong><b>إدارة الموارد البشرية – قسم التسجيل والقبول</b><small>محافظة إب – السحول – نقطة الأميرة – طريق شعب يافع | 778901496</small></div></div>
          <div className="brand exam-brand"><div><strong>ألوان الكناري</strong><span>{isFoodEngineeringTrack ? 'الاختبار التخصصي للجودة والكيمياء والهندسة الغذائية' : /جودة|quality/i.test(position) ? 'اختبار مراقب جودة الصناعات الغذائية' : 'اختبار القبول التخصصي – ' + position}</span></div></div>
          <div className="timer"><Clock3 size={20} /><span>{String(minutes).padStart(2, '0')}:{String(seconds).padStart(2, '0')}</span></div>
          <div className="candidate-mini"><span>{name.slice(0, 1)}</span><div><b>{name}</b><small>{position}</small></div></div>
        </header>
        <main className="exam-main">
          {candidateUploadNotice && <p className="candidate-upload-status" role="status">{candidateUploadNotice}</p>}
          <section className="exam-welcome-message" role="note" aria-label="رسالة ترحيبية للمتقدم">
            <strong>رسالة ترحيب من شركة ألوان الكناري</strong>
            <p>{examWelcomeMessage}</p>
          </section>
          <aside className="question-nav">
            <div className="progress-label"><span>تقدم الاختبار</span><b>{answeredCount} / {testQuestions.length}</b></div>
            <div className="progress-track"><div style={{ width: `${progress}%` }} /></div>
            <div className="question-grid" aria-label="ترقيم الأسئلة — لا يمكن الرجوع للسؤال السابق">
              {testQuestions.map((item, index) => (
                <span key={item.id} className={`${index === current ? 'current' : ''} ${answers[item.id] !== undefined ? 'answered' : ''}`}>{index + 1}</span>
              ))}
            </div>
          </aside>
          <section className="question-card">
            <div className="question-meta"><span>السؤال {current + 1} من {testQuestions.length}</span><span>الوقت المتبقي للسؤال: {String(Math.floor(questionSecondsLeft / 60)).padStart(2, '0')}:{String(questionSecondsLeft % 60).padStart(2, '0')}</span><span className={question.type === 'essay' ? 'essay-tag' : ''}>{question.type === 'essay' ? 'مقالي • تصحيح يدوي' : 'موضوعي'}</span></div>
            <h1>{displayText(question.text)}</h1>
            {question.type === 'objective' ? (
              <div className="options">
                {question.options?.map((option, index) => (
                  <button key={typeof option === 'object' && option?.id ? option.id : index} className={answers[question.id] === displayText(option, '') ? 'selected' : ''} onClick={() => setAnswers({ ...answers, [question.id]: displayText(option, '') })}>
                    <span>{String.fromCharCode(1571 + index)}</span>{displayText(option)}
                  </button>
                ))}
              </div>
            ) : (
              <textarea value={answers[question.id] || ''} onChange={(event) => setAnswers({ ...answers, [question.id]: event.target.value })} onPaste={(event)=>{event.preventDefault();setExamError('اللصق غير مسموح. اكتب إجابتك بنفسك.')}} onDrop={(event)=>event.preventDefault()} autoComplete="off" spellCheck={false} placeholder="اكتب إجابتك هنا..." />
            )}
            {examError && <p role="alert" className="setup-note">{examError}</p>}
            <footer className="question-footer">
              {current < testQuestions.length - 1 ? (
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
        <div className="brand"><img className="company-logo public-company-logo" src={COMPANY_LOGO_DATA_URI} alt="شعار شركة ألوان الكناري للصناعات الغذائية"/><div><strong>{platformSettings.company_name}</strong><span>{platformSettings.platform_title}</span></div></div>
        <div className="register-header-actions">
          <button className="install-app-btn" type="button" onClick={() => { window.history.pushState({}, '', '/'); setScreen('home') }}>العودة للرئيسية</button>
          {platformSettings.allow_pwa_install && !appInstalled && <button className="install-app-btn" type="button" onClick={installApp}><span>＋</span> تثبيت التطبيق</button>}
        </div>
      </header>
      <main className="register-main">
        <section className="register-visual">
          <div className="visual-overlay" />
          <div className="visual-copy"><span>بوابة التوظيف الرسمية</span><h1>ابدأ مسيرتك مع <strong>ألوان الكناري</strong></h1><p>قدّم بياناتك بثقة، وأكمل إجراءات المفاضلة والاختبار عبر بوابة رقمية عربية سهلة وآمنة.</p><p className="candidate-food-slogan">سلامة غذائكم عهدنا، وجودة منتجاتنا مسؤوليتنا.</p></div>
        </section>
        <section className="register-form-section">
          <div className="candidate-entry-card" dir="rtl">
            <div className="candidate-entry-copy">
              <span>رابط الدخول الرسمي للمتقدمين</span>
              <h2>رابط المتقدمين لعملية المفاضلة</h2>
              <p>ابدأ طلبك من هنا. وعند تأهيلك للاختبار سيُخصص لك رابط دخول مستقل مرتبط بملفك.</p>
              <code>{window.location.origin}/</code>
            </div>
            <div className="candidate-entry-actions">
              <button type="button" className={candidateEntryTab === 'register' ? 'candidate-enter-link' : 'candidate-copy-link'} onClick={() => setCandidateEntryTab('register')}>التقديم والمفاضلة</button>
              <button type="button" className={candidateEntryTab === 'retake' ? 'candidate-enter-link' : 'candidate-copy-link'} onClick={() => { setCandidateEntryTab('retake'); setRetakeNotice('') }}>طلب إعادة الاختبار</button>
              <button type="button" className="candidate-copy-link" onClick={() => { void navigator.clipboard.writeText(window.location.origin + '/').then(() => window.alert('تم نسخ رابط المتقدمين بنجاح.')).catch(() => window.prompt('انسخ رابط المتقدمين:', window.location.origin + '/')) }}>نسخ رابط المتقدمين</button>
            </div>
          </div>
          <section className="candidate-access-guidance" aria-label="إرشادات التقديم والخصوصية">
            <div className="candidate-access-heading"><ShieldCheck size={22}/><div><strong>خصوصيتك محفوظة</strong><span>بياناتك وملفك ونتائجك لا تظهر للمتقدمين الآخرين، والاطلاع على التقييم والتصحيح مخصص لإدارة الموارد البشرية.</span></div></div>
            <div className="candidate-access-steps">
              <div><b>01</b><span><strong>أكمل بياناتك</strong><small>أدخل بياناتك الصحيحة وارفق المعلومات المطلوبة.</small></span></div>
              <div><b>02</b><span><strong>أجرِ اختبارك</strong><small>استخدم رابط الاختبار الفردي المرسل لك ولا تشاركه مع غيرك.</small></span></div>
              <div><b>03</b><span><strong>تابع الإشعارات</strong><small>تُستخدم بيانات التواصل المسجلة لإشعارك باستلام الاختبار وبالنتيجة بعد اعتماد التصحيح.</small></span></div>
            </div>
          </section>
          {candidateEntryTab === 'retake' && <form className="register-form" onSubmit={submitPortalRetakeRequest}>
            <div className="form-heading"><span>خدمة المتقدمين</span><h2>طلب إعادة الاختبار</h2><p>أدخل اسمك الرباعي ورقمك الوطني كما هما في البطاقة الشخصية، ثم وضّح سبب طلب الإعادة. سيصل الطلب إلى مدير المنصة للمراجعة والاعتماد.</p></div>
            <label>الاسم الرباعي كاملاً<input type="text" autoComplete="name" value={retakeFullName} onChange={e=>setRetakeFullName(e.target.value)} placeholder="الاسم الأول والثاني والثالث والرابع" minLength={8} required /></label>
            <label>الرقم الوطني<input inputMode="numeric" value={retakeNationalId} onChange={e=>setRetakeNationalId(e.target.value.replace(/\D/g,'').slice(0,11))} placeholder="11 رقماً كما في البطاقة الشخصية" minLength={11} maxLength={11} required /></label>
            <label>سبب طلب إعادة الاختبار<textarea rows={4} value={retakeReason} onChange={e=>setRetakeReason(e.target.value)} minLength={10} placeholder="اشرح سبب طلب إعادة الاختبار بالتفصيل..." required /></label>
            {retakeNotice && <p className="setup-note" role="status">{retakeNotice}</p>}
            <button className="candidate-enter-link" type="submit" disabled={retakeBusy}>{retakeBusy ? 'جارٍ التحقق وإرسال الطلب...' : 'إرسال طلب إعادة الاختبار'}</button>
          </form>}
          {candidateEntryTab === 'register' && <>
          {platformSettings.maintenance_mode && platformSettings.announcement && <div className="platform-public-announcement" role="status">{platformSettings.announcement}</div>}
          {!platformSettingsReady ? <div id="applicant-registration-form" className="platform-closed-card"><h2>جارٍ تجهيز صفحة التقديم</h2><p>يرجى الانتظار قليلاً حتى تحميل إعدادات المنصة.</p></div> : platformSettings.maintenance_mode || !platformSettings.registration_open ? <div id="applicant-registration-form" className="platform-closed-card"><h2>{platformSettings.maintenance_mode?'المنصة تحت الصيانة':'التسجيل غير متاح حالياً'}</h2><p>{platformSettings.maintenance_mode?'نعمل على تحسين المنصة. يرجى العودة لاحقاً.':'نشكرك على اهتمامك بالانضمام إلى فريقنا. لا نستقبل طلبات جديدة في الوقت الحالي.'}</p>{platformSettings.support_phone && <p>للاستفسار: {platformSettings.support_phone}</p>}</div> : <form id="applicant-registration-form" className="register-form" onSubmit={startExam}>
            <div className="form-heading"><span>تسجيل المتقدم</span><h1>أدخل بياناتك للبدء</h1><p>يرجى التأكد من صحة البيانات قبل بدء الاختبار</p></div>
            <div className="form-section-title">البيانات الأساسية</div>
            <label>الاسم الرباعي الكامل<input value={name} onChange={(e) => setName(e.target.value)} placeholder="الاسم الأول واسم الأب والجد واللقب" minLength={8} required /><small>أدخل أربعة أسماء على الأقل كما هي في البطاقة الشخصية.</small></label>
            <label>الرقم الوطني<input inputMode="numeric" value={nationalId} onChange={(e) => setNationalId(e.target.value.replace(/\D/g, '').slice(0, 11))} placeholder="11 رقماً كما في البطاقة الشخصية" minLength={11} maxLength={11} pattern="[0-9]{11}" required /></label>
            <label>العمر<input type="number" min="22" max="75" step="1" value={profile.age} onChange={e=>setProfile({...profile,age:e.target.value})} placeholder="أدخل عمرك بالسنوات" required /></label>
            <label>البريد الإلكتروني <span className="optional-document">(اختياري)</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" autoComplete="email" /></label>
            <label>رقم الجوال<div className="phone-input"><span>+967</span><input value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 9))} placeholder="7xxxxxxxx" minLength={9} maxLength={9} required /></div></label>
            <label>المؤهل العلمي<select value={profile.qualification} onChange={(e) => setProfile({...profile,qualification:e.target.value,major:''})} required>
              <option value="">اختر المؤهل العلمي</option><option>الثانوية العامة</option><option>دبلوم</option><option>بكالوريوس</option><option>ماجستير</option><option>دكتوراه</option><option>أخرى</option>
            </select></label>
            <label>التخصص العلمي<select value={profile.major} onChange={(e) => setProfile({...profile,major:e.target.value})} required disabled={!profile.qualification}>
              <option value="">{profile.qualification ? 'اختر التخصص العلمي' : 'اختر المؤهل أولاً'}</option>
              {availableMajorOptions.map(majorOption=><option key={majorOption} value={majorOption}>{majorOption}</option>)}
            </select><small>تظهر التخصصات بحسب المؤهل العلمي الذي اخترته.</small></label>
            <label>الوظيفة المتقدم إليها<select value={position} onChange={(e) => setPosition(e.target.value)} required>
              <option>محاسب</option><option>محاسب تكاليف</option><option>محاسب مبيعات</option><option>مدقق مالي</option><option>مراقب جودة</option><option>مراقبة جودة</option><option>أخصائي جودة</option><option>مهندس غذائي</option><option>مهندس تصنيع غذائي</option><option>كيميائي أغذية</option><option>كيميائي غذائي</option><option>أخصائي تصنيع غذائي</option><option>إدارة أعمال</option><option>إدارة عامة</option><option>مدير إداري</option><option>قانوني</option><option>محامي</option><option>أخصائي موارد بشرية</option><option>شؤون موظفين</option><option>مشرف</option><option>مفتش</option><option>سائق</option><option>سائق رافعة شوكية</option><option>مندوب مبيعات</option><option>مشغل مكائن</option><option>عامل إنتاج</option><option>فني كهرباء</option><option>فني ميكانيكي</option><option>ميكاترونكس</option><option>فني تحكم صناعي</option><option>فني تكييف وتبريد</option><option>أمين مخزن</option><option>مدخل بيانات</option><option>حارس بوابة أمنية</option><option>حارس أمني</option><option>أمن صناعي</option><option>تقنية معلومات</option><option>فني شبكات</option><option>مسؤول شبكات</option>
            </select></label>
            <div className="form-section-title">المرفقات المطلوبة</div>
            <p className="optional-documents-note">ارفع صورة الهوية والسيرة الذاتية. صورة الهوية مطلوبة للتحقق من الرقم الوطني، والسيرة الذاتية مطلوبة لاستكمال ملف التقديم. PDF أو Word أو صورة واضحة، حتى 10 ميجابايت لكل ملف.</p>
            {([{key:'national_id',label:'صورة البطاقة الشخصية',required:true},{key:'cv',label:'السيرة الذاتية',required:true}] as const).map(item=><label key={item.key}>{item.label}<input type="file" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.webp" required onChange={e=>{const files=Array.from(e.target.files||[]);if(files.some(f=>f.size>10*1024*1024)){setRegistrationNotice('حجم الملف الواحد يجب ألا يتجاوز 10 ميجابايت.');e.target.value='';return;}setApplicantFiles({...applicantFiles,[item.key]:files.slice(0,1)});setRegistrationNotice(files.length?'تم اختيار الملف بنجاح.':'')}} /></label>)}
            <div className="exam-info"><div><Clock3 size={20}/><span><b>تُحدد تلقائياً</b><small>مدة الاختبار حسب النموذج المخصص</small></span></div><div><ShieldCheck size={20}/><span><b>تُحسب تلقائياً</b><small>الدرجة الكلية حسب أسئلة التخصص</small></span></div></div>
            {registrationNotice && <p className="setup-note" role="status">{registrationNotice}</p>}
            {!isSupabaseConfigured && <p className="setup-note">الوضع التجريبي نشط: أضف متغيرات Supabase لربط التسجيلات بقاعدة البيانات.</p>}
            <button className="primary-btn start-btn" type="submit" disabled={registrationLoading}>{registrationLoading ? "جارٍ تسجيل البيانات..." : "بدء الاختبار"} <ArrowLeft size={19} /></button>
          </form>}
          </>}
        </section>
      </main>
      <ScreenNavigation onBack={() => { window.history.pushState({}, '', '/'); setScreen('home') }} onHome={() => { window.history.pushState({}, '', '/'); setScreen('home') }} onExit={() => { window.history.pushState({}, '', '/'); setScreen('home') }} />
    </div>
  )
}

export default App