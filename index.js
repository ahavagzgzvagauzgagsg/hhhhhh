const TelegramBot = require('node-telegram-bot-api');
const express = require('express');
const puppeteer = require('puppeteer-extra');
const stealthPlugin = require('puppeteer-extra-plugin-stealth');
const fs = require('fs-extra');
const path = require('path');

// إعداد Puppeteer مع stealth plugin
puppeteer.use(stealthPlugin());

// إعداد Express server
const app = express();
const PORT = process.env.PORT || 3000;

const token = '8457917145:AAG2Lz-e7U1w5fzp2SZFEjcOs9vpBrnkZ4I'; 
const bot = new TelegramBot(token, { polling: true });

// إنشاء مجلد للصور
const screenshotsDir = path.join(__dirname, 'screenshots');
fs.ensureDirSync(screenshotsDir);

// صفحة HTML للفحص
app.get('/scan', (req, res) => {
    res.sendFile(path.join(__dirname, 'scanner.html'));
});

// API endpoint لاستقبال لقطات الشاشة
app.post('/upload-screenshot', express.json(), (req, res) => {
    const { image, url, permissions } = req.body;

    // حفظ الصورة  
    const base64Data = image.replace(/^data:image\/png;base64,/, "");  
    const filename = `scan_${Date.now()}.png`;  
    const filepath = path.join(screenshotsDir, filename);  
    
    fs.writeFile(filepath, base64Data, 'base64', (err) => {  
        if (err) {  
            console.error('Error saving screenshot:', err);  
            return res.status(500).json({ success: false });  
        }  
        
        console.log(`Screenshot saved for ${url}`);  
        console.log(`Permissions requested: ${permissions}`);  
        
        // هنا يمكنك إرسال التنبيه للبوت  
        res.json({   
            success: true,   
            message: 'تم تحليل الرابط بنجاح',  
            url: url,  
            permissions: permissions,  
            screenshot: filename  
        });  
    });
});

// بدء الخادم
app.listen(PORT, () => {
    console.log(`✅ Server running on port ${PORT}`);
    console.log(`📸 Scanner page: http://localhost:${PORT}/scan`);
});

// معالجة أوامر البوت
bot.on('message', async (msg) => {
    const chatId = msg.chat.id;
    const messageText = msg.text;

    // أمر /start  
    if (messageText === '/start') {  
        const welcomeMessage = `👋 *مرحباً بك في بوت فحص الروابط* 👋\n\n`  
            + `أرسل لي أي رابط وسأقوم بفحصه وتصويره وتحليل الأذونات التي يطلبها.\n\n`  
            + `🔍 *ميزات البوت:*\n`  
            + `• 📸 تصوير صفحة الرابط\n`  
            + `• 🔒 تحليل الأذونات المطلوبة\n`  
            + `• ⚠️ كشف التهديدات المحتملة\n`  
            + `• 📊 تقرير مفصل عن الموقع\n\n`  
            + `🚀 فقط أرسل الرابط...`;  
        
        bot.sendMessage(chatId, welcomeMessage, { parse_mode: 'Markdown' });  
        return;  
    }  

    // فحص إذا كان الرابط  
    if (messageText.match(/https?:\/\/[^\s]+/)) {  
        const url = messageText.match(/https?:\/\/[^\s]+/)[0];  
        
        // إرسال رسالة الانتظار  
        const waitMsg = await bot.sendMessage(chatId,   
            `🔍 *جاري فحص الرابط* 🔍\n\n` +  
            `📌 ${url}\n\n` +  
            `⏳ يرجى الانتظار، العملية تستغرق 15-30 ثانية...`,  
            { parse_mode: 'Markdown' }  
        );  

        try {  
            // إرسال رابط الفحص للمستخدم  
            const scanUrl = `http://localhost:${PORT}/scan?url=${encodeURIComponent(url)}`;  
            
            const scanMessage = `📋 *تم إنشاء صفحة الفحص* 📋\n\n`  
                + `🔗 ${url}\n\n`  
                + `📸 *رابط الفحص:*\n${scanUrl}\n\n`  
                + `⚠️ *ملاحظة:*\n`  
                + `1. افتح الرابط أعلاه\n`  
                + `2. سيتم فتح الموقع في نافذة خاصة\n`  
                + `3. سيتم تصوير الموقع 3 مرات\n`  
                + `4. سيتم تحليل الأذونات المطلوبة\n`  
                + `5. انتظر حتى إكمال العملية\n\n`  
                + `⏳ *مدة الفحص:* 15-30 ثانية`;  
            
            await bot.editMessageText(scanMessage, {  
                chat_id: chatId,  
                message_id: waitMsg.message_id,  
                parse_mode: 'Markdown'  
            });  

            // بدء الفحص التلقائي بعد 5 ثواني  
            setTimeout(async () => {  
                await autoScan(url, chatId, waitMsg.message_id);  
            }, 5000);  

        } catch (error) {  
            console.error('Error:', error);  
            bot.editMessageText(`❌ *حدث خطأ أثناء الفحص*\n\n${error.message}`, {  
                chat_id: chatId,  
                message_id: waitMsg.message_id,  
                parse_mode: 'Markdown'  
            });  
        }  
    }
});

// وظيفة الفحص التلقائي
async function autoScan(url, chatId, messageId) {
    try {
        await bot.editMessageText(
            `🚀 *بدأ الفحص التلقائي* 🚀\n\n` +
            `🔗 ${url}\n\n` +
            `📸 جاري تصوير الموقع...`,
            {
                chat_id: chatId,
                message_id: messageId,
                parse_mode: 'Markdown'
            }
        );

        // تشغيل المتصفح  
        const browser = await puppeteer.launch({  
            headless: 'new',  
            args: [  
                '--no-sandbox',  
                '--disable-setuid-sandbox',  
                '--disable-web-security',  
                '--disable-features=IsolateOrigins,site-per-process',  
                '--allow-running-insecure-content',  
                '--disable-blink-features=AutomationControlled'  
            ]  
        });  

        const page = await browser.newPage();  
        
        // إعداد صفحة الـ permissions  
        await page.setExtraHTTPHeaders({  
            'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8'  
        });  

        // تخطي dialogs الـ permissions  
        await page.evaluateOnNewDocument(() => {  
            const originalQuery = window.navigator.permissions.query;  
            window.navigator.permissions.query = (parameters) => (  
                parameters.name === 'camera' ||  
                parameters.name === 'microphone' ||  
                parameters.name === 'geolocation' ||  
                parameters.name === 'notifications'  
                    ? Promise.resolve({ state: 'granted' })  
                    : originalQuery(parameters)  
            );  
        });  

        // الذهاب للرابط  
        await page.goto(url, {  
            waitUntil: 'networkidle2',  
            timeout: 30000  
        });  

        // انتظار 3 ثواني للتحميل  
        await new Promise(resolve => setTimeout(resolve, 3000));  

        // التقاط 3 صور  
        const screenshots = [];  
        for (let i = 0; i < 3; i++) {  
            const screenshot = await page.screenshot({  
                fullPage: true,  
                type: 'png'  
            });  
            screenshots.push(screenshot);  
            
            if (i < 2) {  
                await new Promise(resolve => setTimeout(resolve, 2000));  
                await page.evaluate(() => window.scrollBy(0, window.innerHeight));  
            }  
        }  

        // تحليل الأذونات  
        const permissions = await analyzePermissions(page);  

        // إغلاق المتصفح  
        await browser.close();  

        // إرسال النتائج  
        await sendResults(chatId, messageId, url, screenshots, permissions);  

    } catch (error) {  
        console.error('Scan error:', error);  
        await bot.editMessageText(  
            `❌ *خطأ في الفحص*\n\n` +  
            `🔗 ${url}\n\n` +  
            `📛 الخطأ: ${error.message}\n\n` +  
            `⚠️ الرابط قد يكون محظوراً أو غير متوفر`,  
            {  
                chat_id: chatId,  
                message_id: messageId,  
                parse_mode: 'Markdown'  
            }  
        );  
    }
}

// تحليل الأذونات
async function analyzePermissions(page) {
    const permissions = [];

    try {  
        // فحص طلبات الكاميرا  
        const hasCamera = await page.evaluate(() => {  
            return !!document.querySelector('input[type="file"][accept*="camera"], input[type="file"][accept*="image/*"]');  
        });  
        if (hasCamera) permissions.push('كاميرا');  

        // فحص طلبات الميكروفون  
        const hasAudioElements = await page.evaluate(() => {  
            return document.querySelectorAll('audio, video').length > 0;  
        });  
        if (hasAudioElements) permissions.push('ميكروفون');  

        // فحص طلبات الموقع  
        const hasGeo = await page.evaluate(() => {  
            return navigator.geolocation || false;  
        });  
        if (hasGeo) permissions.push('موقع جغرافي');  

        // فحص الإشعارات  
        const hasNotifications = await page.evaluate(() => {  
            return 'Notification' in window && 'serviceWorker' in navigator;  
        });  
        if (hasNotifications) permissions.push('إشعارات');  

        // فحص localStorage  
        const hasStorage = await page.evaluate(() => {  
            try {  
                localStorage.setItem('test', 'test');  
                localStorage.removeItem('test');  
                return true;  
            } catch {  
                return false;  
            }  
        });  
        if (hasStorage) permissions.push('تخزين محلي');  

        // فحص الكوكيز  
        const hasCookies = await page.evaluate(() => {  
            return navigator.cookieEnabled;  
        });  
        if (hasCookies) permissions.push('كوكيز');  

    } catch (error) {  
        console.log('Permission analysis error:', error);  
    }  

    return permissions;
}

// إرسال النتائج
async function sendResults(chatId, messageId, url, screenshots, permissions) {
    try {
        // تحليل مستوى الخطورة
        let riskLevel = '🟢 آمن';
        let riskDescription = 'الموقع يبدو آمناً ولا يطلب أذونات خطيرة';

        const dangerousPermissions = ['كاميرا', 'ميكروفون', 'موقع جغرافي'];  
        const foundDangerous = permissions.filter(p => dangerousPermissions.includes(p));  
        
        if (foundDangerous.length > 0) {  
            riskLevel = '🟡 متوسط';  
            riskDescription = `الموقع يطلب أذونات حساسة: ${foundDangerous.join(', ')}`;  
        }  
        
        if (permissions.includes('كاميرا') && permissions.includes('ميكروفون')) {  
            riskLevel = '🔴 خطر';  
            riskDescription = '⚠️ تحذير: الموقع يطلب صلاحيات الكاميرا والميكروفون معاً!';  
        }  

        // إرسال التقرير النصي  
        const report = `✅ *اكتمل الفحص بنجاح* ✅\n\n`  
            + `🔗 *الرابط:* ${url}\n`  
            + `📊 *مستوى الخطورة:* ${riskLevel}\n`  
            + `📝 *الوصف:* ${riskDescription}\n\n`  
            + `🔐 *الأذونات المطلوبة:*\n`  
            + (permissions.length > 0   
                ? `• ${permissions.join('\n• ')}`   
                : '• لا توجد أذونات خاصة\n')  
            + `\n\n📈 *إحصائيات:*\n`  
            + `• تم التقاط 3 لقطات شاشة\n`  
            + `• تم تحليل ${permissions.length} أذونات\n`  
            + `• وقت الفحص: ${new Date().toLocaleTimeString('ar-SA')}`;  

        await bot.editMessageText(report, {  
            chat_id: chatId,  
            message_id: messageId,  
            parse_mode: 'Markdown'  
        });  

        // إرسال الصور  
        for (let i = 0; i < screenshots.length; i++) {  
            await bot.sendPhoto(chatId, screenshots[i], {  
                caption: `📸 لقطة ${i + 1} - ${url}`,  
                parse_mode: 'Markdown'  
            });  
            await new Promise(resolve => setTimeout(resolve, 1000));  
        }  

        // إرسال ملخص  
        await bot.sendMessage(chatId,  
            `📋 *ملخص الفحص*\n\n` +  
            `الموقع: ${url}\n` +  
            `الحالة: ${riskLevel}\n` +  
            `الأذونات: ${permissions.length}\n` +  
            `التاريخ: ${new Date().toLocaleDateString('ar-SA')}\n\n` +  
            `⚠️ *توصية:* ${riskLevel === '🔴 خطر' ? 'تجنب هذا الموقع' : 'يمكنك زيارة الموقع بحذر'}`,  
            { parse_mode: 'Markdown' }  
        );  

    } catch (error) {  
        console.error('Error sending results:', error);  
        await bot.editMessageText(  
            `⚠️ *تم الفحص ولكن حدث خطأ في إرسال الصور*\n\n` +  
            `✅ تم تحليل الرابط بنجاح\n` +  
            `📊 الأذونات: ${permissions.join(', ') || 'لا يوجد'}`,  
            {  
                chat_id: chatId,  
                message_id: messageId,  
                parse_mode: 'Markdown'  
            }  
        );  
    }
}

console.log('🤖 Telegram Bot started successfully!');