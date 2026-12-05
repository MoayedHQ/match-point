# دليل إعدادات السيرفر

## طريقة تشغيل السيرفر

ما يحتاج تعدل على كل الملفات عشان تشغل السيرفر
كل اللي عليك تعدل على ملفين أساسيين

| الملف | المطلوب |
| --- | --- |
| `cfg/secrets.cfg` | لايسنس السيرفر ومعلومات الاتصال بقاعدة البيانات |
| `cfg/permissions.cfg` | اللايسنس الشخصي حقك عشان تعطي نفسك صلاحية Owner |

باقي الملفات جاهزة وتشتغل بالإعدادات الافتراضية
ما تحتاج تعدل عليها إلا إذا تبي تغير شيء بالسيرفر

جميع إعدادات اللعب موجودة داخل المسار التالي

`resources/[matchpoint]/[core]/mp_config/`

كل ملف مسؤول عن نظام معين وتقدر تعدل عليه حسب احتياجك

بعد أي تعديل على الإعدادات لازم تسوي ريستارت للسيرفر

---

## إعدادات السيرفر | Server

| وش تبي تعدل | الملف | الإعداد |
| --- | --- | --- |
| عدد اللاعبين والبورت وإصدار اللعبة | `cfg/server.cfg` | `sv_maxclients` / `endpoint_add_*` / `sv_enforceGameBuild` |
| اسم السيرفر اللي يظهر بالواجهات | `shared/core.lua` | `ServerName` |
| السكربتات اللي تشتغل مع السيرفر | `cfg/resources.cfg` | `ensure` |
| سيرفر الديسكورد ورابط الدعوة | `cfg/discord.cfg` | `mp_discord_guild` / `mp_discord_invite` |
| تعطيل نظام الديسكورد بالكامل | `cfg/discord.cfg` | `mp_discord_enabled "false"` |

---

## الإدارة والصلاحيات | Administration

| وش تبي تعدل | الملف | الإعداد |
| --- | --- | --- |
| تحديد الأونر والأدمن | `cfg/permissions.cfg` | `add_principal` |
| صلاحيات كل رتبة إدارية | `server/permissions.lua` | `Ranks` |
| ربط رتب الديسكورد برتب الإدارة | `server/discord.lua` | `Ranks` |
| إعدادات الباند والميوت والتحذيرات | `server/punishments.lua` | `Punishments` |
| أولوية الدخول والسلوات المحجوزة | `server/queue.lua` | `Queue` |
| قوة نظام الأنتي شيت | `server/security.lua` | `KickScore` / `NotifyStaffScore` |
| المجسمات المسموح للاعب ينشئها (حماية من السبّاون) | `server/security.lua` | `BlockClientEntities` / `AllowedClientObjects` / `AllowedClientPeds` |
| حد الطرد والتحذير والباند لكل مشرف بالساعة | `server/punishments.lua` | `ActorLimits` |
| إنشاء رومات اللوقات في الديسكورد تلقائيًا | كونسول السيرفر | اكتب `buildrooms` |
| قتل الـ NPC في لوق الذبح | `server/security.lua` | `LogKills` / `LogNpcKills` |
| زر الراديو وحدود الموجات | `shared/radio.lua` | `Key` / `MinFrequency` / `MaxFrequency` |
| منع موجة أو تخصيصها لأشخاص | لوحة الأدمن داخل اللعبة | صفحة `Radio` |
| اللوقات اللي تنرسل للديسكورد | `server/discord_logs.lua` | `Categories` / `Routes` |
| تصنيفات الريبورتات والمدة بين كل ريبورت | `shared/reports.lua` | `Categories` / `CooldownSeconds` |

---

## إعدادات اللعب | Gameplay

| وش تبي تعدل | الملف | الإعداد |
| --- | --- | --- |
| أماكن السبون | `shared/spawn.lua` | `Points` |
| مناطق الفايتات المفتوحة | `shared/spawn.lua` | `Zones` |
| السماح بالمركبات في كل منطقة أو ساحة | `shared/spawn.lua` / `shared/arenas.lua` | `vehicles = true` أو `false` |
| مدة الراوند وعدد الراوندات للفوز ومدة اللوبي | `shared/ranked.lua` | `RoundSeconds` / `RoundsToWin` / `LobbySeconds` |
| أسلحة الرانك | `shared/ranked.lua` | `Loadout` |
| رتب الرانك ونظام النقاط | `shared/ranked.lua` | `Tiers` / `StartRating` / `KFactor` |
| عدد الكوينز عند الفوز | `shared/ranked.lua` | `WinCoins` |
| مكان منصة التوب 3 ووقفات اللاعبين | `shared/ranked.lua` | `Podiums` / `PodiumAnims` |
| ساحات الفايتات | `shared/arenas.lua` | `Arenas` |
| أغراض المتجر والأسعار | `shared/shop.lua` | `Items` / `Categories` |
| حجم الإنفنتوري والأغراض وأغراض البداية | `shared/inventory.lua` | `PlayerSlots` / `Items` / `StarterKit` |
| ارتداد الأسلحة | `shared/world.lua` | `Recoil` |
| زر الكراوتش | `shared/world.lua` | `Crouch` |
| الجو والوقت | `shared/world.lua` | `Weather` |
| سيارات الشوارع والبوتات والشرطة | `shared/world.lua` | `World` |
| منطقة اللوبي والشاشات | `shared/lobby.lua` | `Lobby` |
| كاميرا السجن | `shared/jail.lua` | `JailScene` |

---

## إعدادات الواجهات | Interface

| وش تبي تعدل | الملف | الإعداد |
| --- | --- | --- |
| زر فتح المنيو وقائمة التنقل | `shared/menu.lua` | `Key` / `Travel` |
| عناصر الهود وحجمها | `shared/hud.lua` | `PlayerHUD` / `WeaponHUD` / `Scale` |
| زر الشات وطول الرسائل والأوامر | `shared/chat.lua` | `Key` / `MaxLength` / `Commands` |
| أشكال الكروس هير وخيارات السماء | `shared/personal.lua` | `Crosshair` / `Sky` |
| آيديات اللاعبين والأسماء اللي فوق روسهم | `shared/identity.lua` | `Overhead` / `Names` |
| موديلات الشخصيات والملابس الافتراضية | `shared/appearance.lua` | `Models` / `DefaultOutfits` |

---

## ملاحظات مهمة | Important Notes

**Shared Files**

ملفات `shared/` توصل لجميع اللاعبين
لا تحط فيها أي لايسنس سري أو توكن أو باسورد

**Server Files**

ملفات `server/` تبقى داخل السيرفر وما تنرسل للاعبين

**Coordinates**

الإحداثيات تكون بصيغة `x, y, z`
إذا تبي تغير مكان معين رح للمكان داخل اللعبة وخذ إحداثياته

**Restart**

بعد أي تعديل على الإعدادات سو ريستارت للسيرفر عشان تتطبق التعديلات