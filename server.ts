import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

// Shared server-side Gemini client
const geminiClient = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  // Health check endpoint
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'red-line-erp',
      aiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  // Server-side AI product image recognition endpoint
  app.post('/api/ai/recognize-product', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'مفتاح خدمة الذكاء الاصطناعي غير مضبوط في الخادم حالياً.',
      });
      return;
    }

    try {
      const { imageBase64, mimeType } = req.body ?? {};
      if (typeof imageBase64 !== 'string' || !imageBase64.trim()) {
        res.status(400).json({ error: 'يرجى إرسال صورة صالحة للمنتج.' });
        return;
      }

      const normalizedMime =
        typeof mimeType === 'string' && ALLOWED_IMAGE_MIME_TYPES.has(mimeType.toLowerCase())
          ? mimeType.toLowerCase()
          : 'image/jpeg';

      // Strip optional data URL prefix safely
      const rawBase64 = imageBase64.includes(',')
        ? imageBase64.split(',').pop() || ''
        : imageBase64.trim();

      // Reject oversized payloads (> ~7MB decoded)
      if (rawBase64.length > 10_000_000) {
        res.status(413).json({ error: 'حجم الصورة كبير جداً. يرجى اختيار صورة أصغر.' });
        return;
      }

      const interaction = await geminiClient.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'أنت مساعد متخصص في تحليل صور منتجات العناية بالسيارات وإكسسوارات السيارات لمتجر Red Line. ' +
          'استخرج فقط المعلومات المرئية بوضوح في الصورة: اسم المنتج بالعربية والإنجليزية، العلامة التجارية، التصنيف/نوع المنتج، حجم العبوة، رقم الموديل، والباركود إن كان مقروءاً بوضوح تام. ' +
          'قواعد صارمة جداً: لا تخترع أو تخمّن أبداً أسعار الشراء أو البيع أو الكميات أو أرقام الباركود غير المقروءة. اترك أي حقل غير واضح كسلسلة نصية فارغة "".',
        input: [
          {
            type: 'image',
            mime_type: normalizedMime,
            data: rawBase64,
          },
          {
            type: 'text',
            text: 'حلل صورة هذا المنتج وأرجع البيانات المرئية فقط بصيغة JSON مطابقة للمخطط المطلوب.',
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              nameAr: { type: 'string', description: 'اسم المنتج بالعربية إن كان واضحاً أو ترجمة دقيقة لما يظهر على العبوة.' },
              nameEn: { type: 'string', description: 'الاسم الإنجليزي الظاهر على العبوة.' },
              brand: { type: 'string', description: 'العلامة التجارية الظاهرة.' },
              category: { type: 'string', description: 'نوع المنتج مثل: العناية والتلميع، الغسيل والشامبو، المناشف والإكسسوارات، العناية بالإطارات والجنوط، تنظيف المقصورة الداخلية، الحماية والسيراميك، المعطرات، إكسسوارات السيارات.' },
              packageSize: { type: 'string', description: 'حجم العبوة إن ظهر مثل 500ml أو 1L.' },
              modelNumber: { type: 'string', description: 'رقم الموديل إن ظهر بوضوح.' },
              barcode: { type: 'string', description: 'رقم الباركود فقط إذا كان مقروءاً بنسبة 100% وإلا اتركه فارغاً.' },
              description: { type: 'string', description: 'وصف مختصر بناءً على العبوة فقط.' },
              confidenceNote: { type: 'string', description: 'ملاحظة قصيرة بالعربية توضح الحقول التي تم التعرف عليها وما يجب على المستخدم مراجعته.' },
            },
            required: ['nameAr', 'nameEn', 'brand', 'category', 'packageSize', 'modelNumber', 'barcode', 'description', 'confidenceNote'],
          },
        },
        generation_config: {
          thinking_level: 'low',
        },
      });

      const outputText = interaction.output_text?.trim();
      if (!outputText) {
        res.status(502).json({ error: 'تعذر قراءة استجابة تحليل الصورة.' });
        return;
      }

      const parsed = JSON.parse(outputText);
      res.json({
        success: true,
        product: {
          nameAr: String(parsed.nameAr || '').slice(0, 200),
          nameEn: String(parsed.nameEn || '').slice(0, 200),
          brand: String(parsed.brand || '').slice(0, 100),
          category: String(parsed.category || '').slice(0, 100),
          packageSize: String(parsed.packageSize || '').slice(0, 60),
          modelNumber: String(parsed.modelNumber || '').slice(0, 80),
          barcode: String(parsed.barcode || '').slice(0, 80),
          description: String(parsed.description || '').slice(0, 500),
          confidenceNote: String(parsed.confidenceNote || '').slice(0, 400),
        },
      });
    } catch (err) {
      console.error('AI Product Recognition Error:', err);
      const message = err instanceof Error ? err.message : 'حدث خطأ أثناء تحليل الصورة.';
      res.status(500).json({ error: message });
    }
  });

  if (isProduction) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found' });
        return;
      }
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found');
      }
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Red Line ERP server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Red Line ERP server:', err);
  process.exit(1);
});
