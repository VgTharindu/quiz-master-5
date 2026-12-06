# QUIZ MASTER 5 — Security

## කරන්න ඕනෙ දේවල් (එක පාරක් විතරයි)

1. Supabase → **SQL Editor** → `migrations/004_security.sql` එක open කරන්න.
2. `TEACHER_EMAIL` කියන තැනට සර් login වෙන email එක දාන්න → **Run**.
   - Email එක වැරදි නම් "Teacher account not found" කියලා නවතිනවා. කිසිම දෙයක් වෙනස් වෙන්නේ නැහැ.
3. Supabase → **Authentication → Sign In / Providers** → **Allow new users to sign up** → **OFF**.
4. Site එක deploy කරන්න (`vercel.json` එකේ security headers එනවා).

මේ පියවර දෙක (migration සහ deploy) ඕනෑම පිළිවෙළකට කරන්න පුළුවන්. App එක දෙකටම ගැලපෙනවා.

## ළමයි ලියාපදිංචිය (005)

Supabase SQL Editor එකේ `migrations/005_students.sql` එක run කරන්න (004 එකට පස්සේ). ඊට පස්සේ
සර්ගේ dashboard එකේ **👧 ළමයි** section එකේ පන්ති (අකුරු 2ක කේතයක්) හදලා ළමයි register කරන්න.
කලින් නමින් කරපු tests, register කරද්දී නම සහ grade එක ගැළපෙනවා නම් ඒ ළමයාට auto-link වෙනවා.

## Security hardening (006)

`migrations/006_security_hardening.sql` එක 005 ට පස්සේ run කරන්න (දෙපාරක් run කළත් ගැටලුවක් නැහැ).
**006 සහ අලුත් site එක එකට deploy කරන්න, test එකක් live නැති වෙලාවක.** Deploy කළාම දැනට log වෙලා ඉන්න
ළමයින්ට එක පාරක් අංකය ලියලා ආයේ ඇතුල් වෙන්න වෙනවා.

| # | අවදානම (audit) | දැන් |
|---|---|---|
| P2 | අංකය දන්න ඕනෑම කෙනෙක්ට ඉතිහාසය / coins / test පටන් ගැනීම | Login එකෙන් random token එකක් (64 අකුරු). Server එකේ තියෙන්නේ sha256 hash එක විතරයි. දින 30ක් පාවිච්චි නොකළොත් කල් ඉකුත් වෙනවා |
| P3 | අංක අනුමාන කිරීම (60 guesses → ළමයි 40) | Network address එකකින් විනාඩි 15ට වැරදි 20, එක අංකයකට වැරදි 10. ඊට පස්සේ "too many" |
| P4 | Test එක live වෙලා තියෙද්දී වෙන phone එකකින් ඉවර කළ attempt එක open කරලා උත්තර ගැනීම | Test එක ඉවර වෙනකම් පටන් ගත්ත phone එකට විතරයි |
| P5 | `"x"` වගේ උත්තරයකින් මුළු test එකේම ප්‍රතිඵල / coin board කැඩීම | Server එක වැරදි උත්තර අයින් කරනවා. පරණ data තිබුණත් ගණන් කිරීම කැඩෙන්නේ නැහැ |
| P6 | එකම වෙලාවේ tap දෙකකින් attempts දෙකක් | Database එකේ unique index. පරණ duplicates `attempts_duplicates_backup` එකට backup කරලා අයින් කරනවා |
| P7 | Device claim race | Atomic update (එක phone එකකට විතරයි) |
| P8 | Images bucket එකට ඕනෑම file එකක් | Images (jpeg/png/webp) විතරයි, 2 MB |
| P10 | වැරදි question data (correct index එළියේ) | Database checks (අලුත් / edit කරන rows) |
| P11 | සර්ගේ මුරපදය විතරයි | 🔐 2-Step (Authenticator app). On කළාම server එකත් දෙවන පියවර නැතුව teacher data දෙන්නේ නැහැ |
| P12 | Image file names අනුමාන කිරීම | Random UUID names |
| P12 | CSP එකේ inline scripts | Build එකේ තියෙන එකම inline script එක hash එකෙන් විතරයි. Inline handlers නැහැ |
| P13 | පරණ data | `select purge_old_attempts('2026-01-01');` (සර්ට විතරයි, දින 30ට වඩා පරණ) |
| — | Dependencies | Vite 6.4.6, xlsx library එක අයින් කළා. `npm audit` = 0 |

ළමයෙක්ගේ අංකය කාටහරි ලැබුණා නම් හරි phone එකක් නැති වුණා නම් හරි: **👧 ළමයි** → ළමයා ළඟ **📵** →
ඒ ළමයාගේ හැම login එකක්ම අවසන් වෙනවා.

පරීක්ෂා කළේ කොහොමද: `tests/security/` (local PostgreSQL, production නෙවෙයි) සහ browser tests.

### Security check එකෙන් පස්සේ (007)

`migrations/007_security_followup.sql` එක 006 ට පස්සේ run කරන්න.

- **F1:** Network address එක බොරුවට වෙනස් කරලා අංක අනුමාන කරන එක නවත්වන්න, මුළු site එකටම සීමාවක්:
  විනාඩි 15ට වැරදි අංක 200. ඊට වැඩි වුණොත් විනාඩි 15ක් අලුත් logins නවතිනවා. දැනටමත් log වෙලා ඉන්න ළමයින්ට බලපාන්නේ නැහැ.
- **F3:** Helper functions වල search_path fix කළා (Security Advisor warnings).
- **F4:** ළමයා logout වුණාම phone එකේ තියෙන ඒ ළමයාගේ history / coins cache එකත් මැකෙනවා
  (save නොවුණ උත්තර මැකෙන්නේ නැහැ).
- **F2 (සර්ගේ තීරණයට):** Submit කළ ගමන් නිවැරදි උත්තර පේනවා, test එක live වෙලා තියෙද්දිත්.

### තවම ඉතිරි (අවංකව)

- **P1 (PIN):** සර් එක්ක කතා කරලා පස්සේ තීරණය කරනවා. ඒ වෙනකම් අංකය දන්න කෙනෙක්ට ඒ ළමයා විදිහට
  log වෙන්න පුළුවන් (rate limit එකෙන් අංක ගොඩක් අනුමාන කරන එක විතරයි නවත්වන්නේ).
- **P9 (ප්‍රශ්නයකට කාලය):** server එකට ප්‍රශ්නයක් පෙන්නපු වෙලාව දැනගන්න විදිහක් නැති නිසා browser එකෙන් විතරයි.
  Server එකෙන් පාලනය කරන්න ප්‍රශ්න එකින් එක යවන විදිහට app එක වෙනස් කරන්න ඕනෙ (ලොකු වෙනසක්).
- Rate limit එක network address එකෙන්. පන්තියේ හැමෝම එක Wi-Fi එකක නම් එකම address එක, ඒ නිසා සීමාව ලිහිල්.

## Server එකේ ආරක්ෂාව (ඇත්තම ආරක්ෂාව)

| අවදානම | කලින් | දැන් |
|---|---|---|
| ඕනෑම කෙනෙක් sign up වෙලා tables කියවීම / මැකීම | ඕනෑම logged-in user කෙනෙක්ට හැමදේම | `teachers` table එකේ ඉන්න අයට විතරයි |
| වෙන ළමයෙක්ගේ නමින් ඇතුල් වෙලා උත්තර වෙනස් කිරීම | පුළුවන් වුණා | පටන් ගත්ත phone එකෙන් විතරයි (device key) |
| ප්‍රශ්න images upload කිරීම | ඕනෑම logged-in user කෙනෙක් | සර්ට විතරයි |
| දිග නම් / ලොකු data යැවීම | සීමාවක් නැහැ | නම අකුරු 2-60, උත්තර 20KB |
| Coin board (හැම ළමයාගේම නම්) | ඕනෑම logged-in user කෙනෙක් | සර්ට විතරයි |
| Test එක අතරතුර වෙනත් app එකකට යාම (AI) | දැනගන්න විදිහක් නැහැ | ගිය වාර ගණන සර්ගේ ප්‍රතිඵල ලැයිස්තුවේ (screen එකේ) සහ Excel එකේ පෙනෙනවා |

ප්‍රශ්න load කරද්දී (`get_questions`) නිවැරදි උත්තරය කවදාවත් browser එකට යවන්නේ නැහැ. ඒ නිසා
inspect කළත්, network tab එක බැලුවත් test එක අතරතුර උත්තර හොයාගන්න බැහැ. නිවැරදි උත්තර පෙන්වන්නේ
ළමයා submit කළාට පස්සේ විතරයි.

Test එක අතරතුර phone screen එක on කරලා තියාගන්නවා (Wake Lock). ඒ නිසා screen එක auto-lock වීම
"වෙනත් app එකකට ගියා" කියලා ගණන් වෙන්නේ නැහැ. Call එකක් ආවොත් ඒක ගණන් වෙන්න පුළුවන්, ඒ නිසා
මේ ගණන සැකයක් ඇති කරන සලකුණක් විතරයි, සාක්ෂියක් නෙවෙයි.

## Browser එකේ බාධක (deterrents)

ළමයි (සහ teacher නොවන හැමෝම) බලන pages වල:
- Text select කරන්න, copy / cut කරන්න, long-press menu, right-click, images drag කරන්න බැහැ
- F12, Ctrl+Shift+I / J / C, Ctrl+U (view source), Ctrl+S, Ctrl+P block කරලා තියෙනවා
- Print කළොත් හිස් පිටුවක් එනවා
- Production build එකේ source maps නැහැ, code එක minify කරලා

සර්ගේ dashboard එකේ මේවා නැහැ (copy, right-click සාමාන්‍ය විදිහට වැඩ කරනවා).

## සීමාවන් (අවංකව)

- Browser එකකට යවන ඕනෑම දෙයක් දන්න කෙනෙක්ට කියවන්න පුළුවන්. Browser menu එකෙන් DevTools open කරන්න
  හරි, JavaScript off කරන්න හරි පුළුවන්. ඒ නිසා browser බාධක **නවත්වන්නේ සාමාන්‍ය ළමයින්ව විතරයි**.
- **Phone එකෙන් screenshot එකක් අරන් AI එකකට දාන එක, නැත්නම් වෙන phone එකකින් photo එකක් ගන්න එක කිසිම
  website එකකට නවත්වන්න බැහැ.** App එකෙන් එළියට යන එක record වෙන එකයි, test එක ඉවර වෙනකම් උත්තර
  නොපෙන්වන එකයි තමයි ලොකුම ආරක්ෂාව.
- ළමයින් ඇතුල් වෙන්නේ සර් දෙන **access number** එකෙන් (උදා: TC25, `migrations/005_students.sql`).
  ලියාපදිංචි නොවූ අංකයකින් ඇතුල් වෙන්න බැහැ, නමින් ඇතුල් වෙන පරණ ක්‍රමය off කරලා.
- Device key එකෙන් running test එකක් ආරක්ෂා වෙනවා. ඒත් ළමයෙක් phone එක මාරු කළොත් හරි browser data මැකුවොත් හරි,
  test එක ඉවර වෙනකම් ආයේ ඇතුල් වෙන්න බැහැ. එහෙම වුණොත් සර්ට SQL Editor එකේ මෙහෙම reset කරන්න පුළුවන්:
  `update attempts set device_key = null where student_code = 'TC25' and not finished;`
