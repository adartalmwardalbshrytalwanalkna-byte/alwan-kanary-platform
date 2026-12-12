# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `tsrs` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.
# منصة اختبارات ألوان الكناري

منصة عربية للاختبارات الوظيفية في مجال المحاسبة، مبنية باستخدام React وVite وSupabase.

## المميزات

- تسجيل بيانات المتقدمين.
- اختبار محاسبي من 50 سؤالاً.
- مدة الاختبار 60 دقيقة مع مؤقت تنازلي.
- تصحيح آلي للأسئلة الموضوعية.
- تصحيح يدوي للأسئلة المقالية.
- لوحة تحكم للموارد البشرية.
- قاعدة بيانات Supabase جاهزة بالـ schema.

## التشغيل المحلي

```bash
npm install
cp .env.example .env
npm run dev
```

أضف متغيرات مشروع Supabase في ملف `.env`، ثم نفّذ ملف `supabase/schema.sql` داخل SQL Editor.
