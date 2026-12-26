package com.alwancanary.localai

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.lifecycleScope
import com.google.ai.edge.litertlm.Engine
import com.google.ai.edge.litertlm.EngineConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File

class MainActivity : AppCompatActivity() {
    private val pickModelRequest = 4101
    private var engine: Engine? = null
    private var conversation: com.google.ai.edge.litertlm.Conversation? = null
    private lateinit var status: TextView
    private lateinit var output: TextView
    private lateinit var prompt: EditText

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(28, 32, 28, 24)
        }
        status = TextView(this).apply { text = "غير متصل بالنموذج. اختر ملف .litertlm من جهازك." }
        val choose = Button(this).apply {
            text = "اختيار ملف النموذج"
            setOnClickListener {
                val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "*/*"
                }
                startActivityForResult(intent, pickModelRequest)
            }
        }
        prompt = EditText(this).apply {
            hint = "اكتب مهمة اختبارية غير حساسة باللغة العربية"
            minLines = 3
        }
        val run = Button(this).apply {
            text = "تشغيل التحليل محلياً"
            setOnClickListener { runLocalPrompt() }
        }
        output = TextView(this).apply { textSize = 16f; textIsSelectable = true }
        val scroll = ScrollView(this).apply {
            addView(output)
        }
        root.addView(status)
        root.addView(choose)
        root.addView(prompt)
        root.addView(run)
        root.addView(scroll, LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f
        ))
        setContentView(root)
    }

    @Deprecated("Deprecated in Android API; retained for broad device compatibility")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != pickModelRequest || resultCode != Activity.RESULT_OK) return
        val uri: Uri = data?.data ?: return
        contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        lifecycleScope.launch {
            status.text = "جارٍ تجهيز النموذج..."
            try {
                val localPath = withContext(Dispatchers.IO) { copyModelToPrivateStorage(uri) }
                withContext(Dispatchers.IO) {
                    engine?.close()
                    val newEngine = Engine(EngineConfig(modelPath = localPath))
                    newEngine.initialize()
                    engine = newEngine
                    conversation = newEngine.createConversation()
                }
                status.text = "النموذج جاهز على الهاتف. لا يوجد اتصال بالخادم في هذه النسخة."
            } catch (e: Exception) {
                status.text = "تعذر تحميل النموذج: ${e.message ?: "خطأ غير معروف"}"
            }
        }
    }

    private fun copyModelToPrivateStorage(uri: Uri): String {
        val target = File(filesDir, "selected-model.litertlm")
        contentResolver.openInputStream(uri).use { input ->
            requireNotNull(input) { "تعذر قراءة ملف النموذج" }
            target.outputStream().use { output -> input.copyTo(output) }
        }
        require(target.length() > 1_000_000L) { "الملف صغير جداً أو ليس ملف نموذج صالحاً" }
        return target.absolutePath
    }

    private fun runLocalPrompt() {
        val activeConversation = conversation
        val text = prompt.text.toString().trim()
        if (activeConversation == null) {
            status.text = "اختر ملف نموذج .litertlm صالحاً أولاً."
            return
        }
        if (text.isBlank()) return
        lifecycleScope.launch {
            status.text = "جارٍ التوليد محلياً..."
            output.text = ""
            try {
                val answer = withContext(Dispatchers.IO) {
                    val chunks = StringBuilder()
                    activeConversation.sendMessageAsync(text).collect { message ->
                        chunks.append(message.toString())
                    }
                    chunks.toString()
                }
                output.text = answer
                status.text = "اكتمل التحليل محلياً. لم تُرسل بيانات إلى المنصة."
            } catch (e: Exception) {
                status.text = "فشل التشغيل: ${e.message ?: "خطأ غير معروف"}"
            }
        }
    }

    override fun onDestroy() {
        conversation?.close()
        engine?.close()
        super.onDestroy()
    }
}
