# נשמע מוכר?

אתר שמשווה שירים דומים: שומעים את הקטע הדומה בשיר החדש מול המקור, באותה נקודה בדיוק.

## הרצה
```bash
node server.js
```
- האתר: http://localhost:4545
- ניהול: http://localhost:4545/admin (קוד הגישה בקובץ `data/.admin-token`)

אין תלויות. Node 18 ומעלה.

בדיקות בלי לגעת בנתונים האמיתיים: `PORT=4546 DATA_DIR=<עותק של data> node server.js`

## מבנה
| קובץ | מה יש בו |
|---|---|
| `data/songs.json` | שירים: שם, אמן, שנה, מזהה YouTube |
| `data/pairs.json` | זוגות: מקור (`a`), חדש (`b`), סטטוס, מימדים, תיאור, מקורות, קטעים (`segA`/`segB`), `timing` |
| `data/flags.json` | מתגים לכל רכיב רגיש (מיקסר, משחק, ציון, הגשות, media, community) |
| `data/votes.json`, `submissions.json`, `reports.json` | הצבעות, הגשות ופניות |
| `public/app.js` | כל צד הלקוח, כולל נגן ההשוואה (`Compare`) |
| `public/admin.js` | ניהול: אימות תזמונים, הגשות, פניות ומתגים |
| `tools/add-candidates.js` | מכניס לתור האישורים זוגות שהסוכן מצא, אחרי אימות, בדיקת YouTube ובדיקת כפילויות |

## סוכן איתור שירים דומים
ב־Claude Code: `/song-match` (או הסוכן `song-matcher` ברקע). הסוכן מחפש שירים חדשים או ישנים ומכניס זוגות מבוססי מקור לתור **הגשות** ב־`/admin`. שום דבר לא עולה לאתר בלי אישור והאזנה.

```bash
node tools/add-candidates.js candidates.json --dry-run
```

## סוכנים נוספים (`.claude/agents/`)
| סוכן | מה הוא עושה | משנה נתונים? |
|---|---|---|
| `submission-reviewer` | בודק הגשות ממתינות: קורא את המקורות, מאמת שנים, סטטוס, ניסוח וסרטון רשמי, וממליץ לאשר, לתקן או לדחות | לא |
| `video-health-checker` | בודק ב־oEmbed את כל סרטוני ה־YouTube (שבורים, חסומים, לא רשמיים) ומציע חלופות רשמיות | לא |
| `compliance-auditor` | מבקר ניסוח ניטרלי, מדיניות YouTube, פרטיות, נגישות ואבטחה בסיסית | לא |
| `site-tester` | מריץ בדיקות API ועמודים על עותק של הנתונים בפורט 4546 | לא (רק עותק זמני) |

זרימה מומלצת: `song-matcher` ← `submission-reviewer` ← האזנה ואישור ב־`/admin`. אחרי שינוי קוד: `site-tester` ו־`compliance-auditor`.

## האתר הציבורי (GitHub Pages)
האתר עולה לכתובת https://loeh89.github.io כגרסה סטטית, בלי שרת:
- `node tools/publish.js` בונה את האתר (`tools/build-static.js`) ודוחף אותו לענף `gh-pages`, ש־GitHub Pages מגיש ממנו. העדכון מופיע תוך דקה־שתיים.
- הגרסה הציבורית אוצרותית: רק זוגות official, sample, ruled ו־settled, בלי ציון ציבורי ובלי הגשות. המתגים קבועים ב־`PUBLIC_FLAGS` שבסקריפט הבנייה, ולא משפיעים על השרת המקומי.
- דיווח על טעות, בקשת הסרה והצעת תזמון נפתחים באתר הציבורי כ־issue במאגר.
- הניהול נשאר מקומי: מריצים `node server.js`, מאשרים ב־`/admin`, ואז שומרים, דוחפים ומפרסמים:
  ```bash
  git add -A && git commit -m "עדכון זוגות" && git push && node tools/publish.js
  ```
- לבדיקה מקומית של הבנייה בלי לפרסם: `node tools/build-static.js /tmp/sf-dist`.

## לפני עלייה לאוויר (לפי פסק הדין)
1. לאמת בהאזנה לפחות 10 זוגות דרך `/admin`, בלשונית "אימות תזמונים".
2. לבדוק את המיקסר ואת המשחק מול תנאי YouTube API, ולכבות את מה שלא עומד בהם.
3. לבקש מעורך/ת דין לעבור על תנאי השימוש, מדיניות הפרטיות והתוויות media ו־community.
4. להשיק בצורה אוצרותית: official, sample, ruled ו־settled, בלי ציון ציבורי.
5. אימות מנהלים אמיתי, SLA להסרות, ופרטי רכז/ת נגישות.
