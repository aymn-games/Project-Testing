---
name: agp-standard-screens
description: Build or convert an AGP game's settings screen, lobby and win screen in the platform's one approved style, using the shared js/agp-screens.js (window.AGPScreens). Use whenever the owner says «اعتمد تنسيق وتصميم شاشة الإعدادات واللوبي والفوز المعتمدة» or anything close — «اعتمد التنسيق المعتمد»، «التنسيق المعتمد»، «نفس تنسيق الإعدادات واللوبي والفوز»، «طبق الشاشات الموحّدة», "approved settings/lobby/win style" — for a new game or an existing one, and whenever a new game needs a settings screen, a lobby or a win screen.
---

# الشاشات المعتمدة: الإعدادات واللوبي والفوز

التنسيق الأساسي الوحيد بالمنصة. المرجع الكامل: `docs/SETTINGS_LOBBY_STYLE.md`. اقرأه قبل أي كود.
المرجع الحي: `games/rock-paper-scissors/` (`rps-settings.js` + `index.html` + `game.html`).

## القاعدة
- الشاشات الثلاث تنبني **بالملف المشترك** `js/agp-screens.js` + `css/agp-settings-screen.css` + `css/agp-screens.css`.
- ممنوع تبني لوبي أو شاشة فوز أو صفوف إعدادات بكود خاص باللعبة، أو تنسخ تنسيق لعبة ثانية.
- ألوان اللعبة ما تغيّر هذي الشاشات. لون الفريق يجي من `teams[i].color` بس.
- تعديل الشكل يصير بالملفات المشتركة، ويتجرّب على أكثر من لعبة (CLAUDE.md).

## الخطوات
1. **حدد نوع اللعبة**:
   - دخول بكلمة بالشات: `mountLobby`.
   - دخول بباركود من الجوال: `mountLobby({ join })`، ومعها قاعدة رقم الغرفة بـCLAUDE.md.
   - فريقين أو أكثر: `mountTeamLobby` و`mountTeamWin`.
   - لعبة ثري دي: حقل `quality` بخيارات `AGPGfx.OPTIONS` الخمسة.
2. **الإعدادات**: ملف `<game>-settings.js` فيه `FIELDS`/`SECTIONS`/`sanitize`/`load`/`save`، وصفحة `index.html` فيها
   `AGPScreens.mountSettings({...})`. انسخ الهيكل من `games/rock-paper-scissors/rps-settings.js` و`index.html`.
3. **اللوبي**: `mountLobby` أو `mountTeamLobby`، و`render(players)` مع كل دخول أو إقصاء، و`setStart(...)`.
   حمّل `js/agp-player-card.js` عشان الإطارات تطلع.
4. **الفوز**: `mountWin` لفائز واحد، و`mountTeamWin` للفريق أو لأكثر من فائز. حمّل `js/agp-win-card.js`.
   - ارسل النقاط بـ`AGPAuth.reportMatchPoints` مرة وحدة.
   - حط نقاط الفائز بـ`setPoints(AGPScreens.awarded(res, winnerIds))`.
5. **الخروج**: `AGPScreens.askExit('بترجع لمكتبة الألعاب', go)`.
6. **التحقق**: صوّر بـPlaywright على:
   - الكمبيوتر 1440×900.
   - الآيباد بالعرض 1180×820 وبالطول 820×1180 (`hasTouch` و`isMobile`).
   - الجوال 390×844.
   
   وتأكد: ما فيه خروج عن الشاشة ولا تراكب، والإطارات على خط واحد، والدخول والإقصاء والبدء والفوز و«إعادة» تشتغل.
7. سجّل التغيير بـ`docs/CHANGELOG.md`.
