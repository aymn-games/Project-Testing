/**
 * تنبيهات تيليجرام لصاحب الموقع. الإعداد: TELEGRAM_BOT_TOKEN بـRender (سري)، ثم
 * زر «اربط تيليجرام» بصفحة طلبات التصميم يفتح البوت برمز مؤقت، والبوت يحفظ
 * رقم المحادثة بـapp_settings. فارغ أو غير مربوط = كل شي هنا ما يسوي شي.
 *
 * notify() تحط الرسالة بطابور بقاعدة البيانات، فلو تعطل الإرسال أو أعاد السيرفر
 * التشغيل تنرسل بعدها. زر «استلمت» يوصل لـ/api/telegram/webhook، وما نقبله إلا
 * برمز سري يعرفه تيليجرام بس (setWebhook secret_token) ومن المحادثة المربوطة.
 */
'use strict';

var crypto = require('crypto');
var db = require('../db/database');
var config = require('../config');
var logger = require('../utils/logger');

var TIMEOUT_MS = 15000;
var LINK_MS = 15 * 60 * 1000;
var KEEP_MS = 24 * 60 * 60 * 1000;
var fetchImpl = null; // للفحوص فقط
var botName = null;
var flushing = null;
var actions = {}; // 'ack' → دالة(id) ترجع نص الرد

db.exec('CREATE TABLE IF NOT EXISTS telegram_outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, payload TEXT NOT NULL, created_at INTEGER NOT NULL)');

function get(key) { var r = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key); return r ? r.value : ''; }
function set(key, value) {
    if (value === null) db.prepare('DELETE FROM app_settings WHERE key = ?').run(key);
    else db.prepare('INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, String(value));
}

function configured() { return Boolean(config.telegramBotToken); }
function chatId() { return configured() ? get('telegram_chat_id') : ''; }
function linked() { return Boolean(chatId()); }
function webhookSecret() { return crypto.createHmac('sha256', String(config.telegramBotToken)).update('agp-telegram-webhook').digest('hex'); }
function same(a, b) {
    a = Buffer.from(String(a || '')); b = Buffer.from(String(b || ''));
    return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
}

function call(method, body) {
    var c = new AbortController();
    var timer = setTimeout(function () { c.abort(); }, TIMEOUT_MS);
    return (fetchImpl || fetch)('https://api.telegram.org/bot' + config.telegramBotToken + '/' + method, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}), signal: c.signal
    }).then(function (res) {
        return res.json().then(function (j) {
            if (j && j.ok) return j.result;
            var err = new Error((j && j.description) || 'telegram_http_' + res.status);
            err.status = res.status;
            throw err;
        });
    }).catch(function (err) {
        // نص الخطأ من fetch ممكن يحمل الرابط وفيه التوكن
        err.message = String(err.message).split(config.telegramBotToken).join('***');
        throw err;
    }).finally(function () { clearTimeout(timer); });
}

/** @returns {boolean} انحطت بالطابور؟ (false = تيليجرام غير مربوط) */
function notify(text, buttons) {
    if (!linked()) return false;
    db.prepare('INSERT INTO telegram_outbox (payload, created_at) VALUES (?, ?)').run(JSON.stringify({ text: text, buttons: buttons || [] }), Date.now());
    setImmediate(flush);
    return true;
}

function flush() {
    if (flushing) return flushing;
    flushing = (async function () {
        db.prepare('DELETE FROM telegram_outbox WHERE created_at < ?').run(Date.now() - KEEP_MS);
        for (;;) {
            var row = linked() && db.prepare('SELECT * FROM telegram_outbox ORDER BY id LIMIT 1').get();
            if (!row) return;
            var p = JSON.parse(row.payload);
            try {
                await call('sendMessage', { chat_id: chatId(), text: p.text, reply_markup: p.buttons.length ? { inline_keyboard: [p.buttons] } : undefined });
            } catch (err) {
                logger.error('Telegram: send failed:', err.message);
                // 400/403 = الرسالة نفسها مرفوضة أو البوت محظور؛ غيرها نعيد المحاولة بالدقيقة الجاية
                if (err.status !== 400 && err.status !== 403) return;
            }
            db.prepare('DELETE FROM telegram_outbox WHERE id = ?').run(row.id);
        }
    }()).finally(function () { flushing = null; });
    return flushing;
}

function setupWebhook() {
    return call('setWebhook', {
        url: String(config.publicApiBaseUrl).replace(/\/+$/, '') + '/api/telegram/webhook',
        secret_token: webhookSecret(), allowed_updates: ['message', 'callback_query']
    });
}

/** رابط يفتح البوت ويربط محادثة الأدمن (صالح 15 دقيقة ولمرة وحدة). */
async function createLink() {
    if (!configured()) return { success: false, error: 'telegram_not_configured' };
    try {
        await setupWebhook();
        botName = botName || (await call('getMe')).username;
    } catch (err) {
        logger.error('Telegram: setup failed:', err.message);
        return { success: false, error: 'telegram_failed' };
    }
    var code = crypto.randomBytes(16).toString('hex');
    set('telegram_link', code + ':' + (Date.now() + LINK_MS));
    return { success: true, url: 'https://t.me/' + botName + '?start=' + code };
}

function unlink() { set('telegram_chat_id', null); db.prepare('DELETE FROM telegram_outbox').run(); return { success: true }; }

function handleUpdate(secret, u) {
    if (!configured() || !same(secret, webhookSecret())) return Promise.resolve(false);
    u = u || {};
    var m = u.message, q = u.callback_query;
    if (m && m.chat && m.chat.type === 'private') {
        var start = /^\/start ([a-f0-9]{32})$/.exec(String(m.text || ''));
        var link = get('telegram_link').split(':');
        if (!start || !same(start[1], link[0]) || !(Number(link[1]) > Date.now())) return Promise.resolve(false);
        set('telegram_link', null);
        set('telegram_chat_id', m.chat.id);
        notify('تم الربط ✅ من الحين يوصلك هنا كل طلب تصميم خاص.');
        return Promise.resolve(true);
    }
    if (q && q.message && q.message.chat && same(q.message.chat.id, chatId())) {
        var a = /^([a-z]+):(\d+)$/.exec(String(q.data || ''));
        var text = a && actions[a[1]] ? actions[a[1]](Number(a[2])) : 'الزر قديم.';
        return call('answerCallbackQuery', { callback_query_id: q.id, text: text }).then(function () { return true; }, function () { return true; });
    }
    return Promise.resolve(false);
}

function start() {
    if (configured()) setupWebhook().catch(function (err) { logger.error('Telegram: setWebhook failed:', err.message); });
}

module.exports = {
    configured: configured, linked: linked, notify: notify, flush: flush, createLink: createLink, unlink: unlink,
    handleUpdate: handleUpdate, start: start,
    onAction: function (name, fn) { actions[name] = fn; },
    _setFetch: function (f) { fetchImpl = f; }, _secret: webhookSecret
};
