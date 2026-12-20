import { Component, StrictMode, Suspense, type ErrorInfo, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

// Give the dedicated admin portal its own install identity on mobile devices.
if (window.location.pathname === '/admin' || window.location.pathname.startsWith('/admin/')) {
  const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')
  if (manifest) manifest.href = '/admin.webmanifest'
  else {
    const link = document.createElement('link')
    link.rel = 'manifest'
    link.href = '/admin.webmanifest'
    document.head.appendChild(link)
  }
  document.title = 'إدارة ألوان الكناري'
  document.querySelector<HTMLMetaElement>('meta[name="application-name"]')?.setAttribute('content', 'إدارة ألوان الكناري')
  document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-title"]')?.setAttribute('content', 'إدارة الكناري')
  document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]')?.setAttribute('href', '/icons/admin-192.png')
}

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  state = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'خطأ غير معروف أثناء تشغيل الواجهة' }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Alwan Canary app render failure:', error, info.componentStack)
  }

  render() {
    if (this.state.hasError) {
      return (
        <main dir="rtl" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24, background: '#f7f8f5', fontFamily: 'Tahoma, Arial, sans-serif' }}>
          <section style={{ width: 'min(520px, 100%)', background: '#fff', border: '1px solid #eadfe1', borderRadius: 14, padding: 24, textAlign: 'center', color: '#281d20' }}>
            <h1 style={{ color: '#a51227' }}>منصة ألوان الكناري</h1>
            <h2>تعذر تشغيل الواجهة</h2>
            <p>تم إيقاف الشاشة البيضاء واستبدالها برسالة تشخيصية. أعد تحميل الصفحة، وإذا تكرر الخطأ أرسل هذه الرسالة للدعم الفني.</p>
            <pre dir="ltr" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', background: '#f7f8f5', padding: 12, borderRadius: 8, textAlign: 'left' }}>{this.state.message}</pre>
            <button type="button" onClick={() => window.location.reload()} style={{ border: 0, borderRadius: 8, background: '#c9152b', color: '#fff', padding: '12px 22px', fontWeight: 700 }}>إعادة تحميل المنصة</button>
          </section>
        </main>
      )
    }
    return this.props.children
  }
}

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  let refreshing = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing) return
    refreshing = true
    window.location.reload()
  })

  window.addEventListener('load', async () => {
    try {
      const registration = await navigator.serviceWorker.register('/sw.js', {
        scope: '/',
        updateViaCache: 'none',
      })
      const checkForUpdate = () => { void registration.update().catch((error) => console.error('تعذر التحقق من تحديث المنصة:', error)) }
      checkForUpdate()
      window.addEventListener('focus', checkForUpdate)
      window.addEventListener('pageshow', checkForUpdate)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') checkForUpdate()
      })
      window.setInterval(checkForUpdate, 5 * 60 * 1000)
    } catch (error) {
      console.error('تعذر تفعيل تحديثات التطبيق:', error)
    }
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <Suspense fallback={
        <main dir="rtl" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24, background: '#f7f8f5', color: '#174b39', fontFamily: 'Tahoma, Arial, sans-serif' }}>
          <section role="status" aria-live="polite" style={{ textAlign: 'center' }}>
            <div style={{ width: 34, height: 34, margin: '0 auto 14px', border: '3px solid #dce8e1', borderTopColor: '#174b39', borderRadius: '50%', animation: 'alwan-loading-spin .8s linear infinite' }} />
            <strong>جارٍ تجهيز الشاشة المطلوبة...</strong>
          </section>
          <style>{'@keyframes alwan-loading-spin{to{transform:rotate(360deg)}}'}</style>
        </main>
      }>
        <App />
      </Suspense>
    </AppErrorBoundary>
  </StrictMode>,
)
