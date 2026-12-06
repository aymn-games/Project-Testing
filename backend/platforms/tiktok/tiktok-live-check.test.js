'use strict';

// «هل يبث؟»: صفحة البث تقول «منتهي» (status 4) → نتأكد من API قبل ما نرفض
var test = require('node:test');
var assert = require('node:assert/strict');
var liveCheck = require('./tiktok-live-check');

// html / api = اللي يرجعه كل مصدر (أو Error)، api: undefined = المصدر غير متوفر بالمكتبة
function fakeLib(html, api) {
    var calls = { html: 0, api: 0, isLive: 0 };
    var lib = {
        TikTokLiveConnection: function () { this.webClient = {}; this.fetchIsLive = function () { calls.isLive++; return Promise.resolve(false); }; },
        fetchRoomInfoFromHtmlRoute: function () { calls.html++; return html instanceof Error ? Promise.reject(html) : Promise.resolve(html); }
    };
    if (api !== undefined) {
        lib.fetchRoomInfoFromApiLiveRoute = function () { calls.api++; return api instanceof Error ? Promise.reject(api) : Promise.resolve(api); };
    }
    liveCheck._setLib(lib);
    liveCheck._clearCache();
    return calls;
}

test('صفحة البث تقول منتهي وAPI يقول يبث → يبث (حالة 7n0__)', async function () {
    var calls = fakeLib({ liveRoom: { status: 4 } }, { data: { liveRoom: { status: 2, liveRoomStats: { userCount: 57 } } } });
    var r = await liveCheck.liveInfo('7n0__');
    assert.deepEqual(r, { live: true, viewers: 57 });
    assert.deepEqual(calls, { html: 1, api: 1, isLive: 0 });
});

test('المصدرين يقولون منتهي → مو في بث', async function () {
    fakeLib({ liveRoom: { status: 4 } }, { data: { liveRoom: { status: 4 } } });
    assert.equal(await liveCheck.isLive('streamer_one'), false);
});

test('صفحة البث تقول منتهي وAPI فشل → null (تعذّر التأكد، المكتبة تكمل بالاتصال الكامل)', async function () {
    fakeLib({ liveRoom: { status: 4 } }, new Error('blocked'));
    assert.equal(await liveCheck.isLive('streamer_one'), null);
});

test('صفحة البث تقول يبث → بدون طلب API إضافي', async function () {
    var calls = fakeLib({ liveRoom: { status: 2, liveRoomStats: { userCount: 9 } } }, { data: { liveRoom: { status: 4 } } });
    assert.deepEqual(await liveCheck.liveInfo('streamer_one'), { live: true, viewers: 9 });
    assert.equal(calls.api, 0);
});

test('null ما ينحفظ بالكاش — المحاولة الجاية تفحص من جديد', async function () {
    var calls = fakeLib({ liveRoom: { status: 4 } }, new Error('blocked'));
    await liveCheck.isLive('streamer_one');
    await liveCheck.isLive('streamer_one');
    assert.equal(calls.html, 2);
});
