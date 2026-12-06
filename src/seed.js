// Starting checklist, inserted once when the app is first set up.
// Everything here can be edited or deleted in the app.
export const SEED_ITEMS = [
  // ---- מיתוג ושיווק ----
  { section: 'branding', title: 'לבחור שם למאפייה', notes: 'להוסיף רעיונות בלשונית "שמות" ולהצביע' },
  { section: 'branding', title: 'לוגו ושפה גרפית (צבעים, פונט)' },
  { section: 'branding', title: 'שלט חזית' },
  { section: 'branding', title: 'עמוד אינסטגרם' },
  { section: 'branding', title: 'פרופיל עסק בגוגל ובוויז' },
  { section: 'branding', title: 'תפריט מודפס / לוח תפריט' },
  { section: 'branding', title: 'קבוצת וואטסאפ / רשימת תפוצה בעמנואל' },
  { section: 'branding', title: 'תוכנית לאירוע פתיחה ומבצע השקה' },

  // ---- ספקים ----
  { section: 'suppliers', title: 'ספק בצק מוכן', notes: 'דרישות: משלוח עד עמנואל, כשרות בד"ץ או לנדא', data: { kashrut: '', delivers: false } },
  { section: 'suppliers', title: 'ספק קפה (פולים / קפסולות)', data: { kashrut: '', delivers: false } },
  { section: 'suppliers', title: 'ספק חלב ומוצרי חלב', data: { kashrut: '', delivers: false } },
  { section: 'suppliers', title: 'אריזות, שקיות וחד-פעמי', data: { kashrut: '', delivers: false } },
  { section: 'suppliers', title: 'חומרי ניקיון', data: { kashrut: '', delivers: false } },
  { section: 'suppliers', title: 'שתייה קרה', data: { kashrut: '', delivers: false } },

  // ---- ציוד ואלקטרוניקה ----
  { section: 'equipment', title: 'תנור אפייה', notes: 'יש כבר הצעת מחיר לציוד – להזין אותה כאן' },
  { section: 'equipment', title: 'מקפיא לבצקים' },
  { section: 'equipment', title: 'מקרר' },
  { section: 'equipment', title: 'מכונת קפה + מטחנה' },
  { section: 'equipment', title: 'ויטרינת תצוגה' },
  { section: 'equipment', title: 'משטחי עבודה ומדפי נירוסטה' },
  { section: 'equipment', title: 'מערכת קופה' },
  { section: 'equipment', title: 'מסוף אשראי' },
  { section: 'equipment', title: 'מצלמות אבטחה' },

  // ---- שיפוץ ----
  { section: 'renovation', title: 'חשמל (כולל חיבור לתנורים)' },
  { section: 'renovation', title: 'אינסטלציה וכיורים' },
  { section: 'renovation', title: 'קירות ורצפה רחיצים' },
  { section: 'renovation', title: 'תאורה' },
  { section: 'renovation', title: 'מיזוג אוויר' },
  { section: 'renovation', title: 'ריהוט ישיבה ודלפק' },
  { section: 'renovation', title: 'צבע ועיצוב פנים' },

  // ---- בירוקרטיה ורישוי ----
  { section: 'bureaucracy', title: 'הסכם שותפות כתוב (מתן ואליעזר)', notes: 'חלוקה 50/50, מה קורה אם אחד רוצה לצאת' },
  { section: 'bureaucracy', title: 'להחליט על מבנה העסק (שותפות / חברה בע"מ)', notes: 'להתייעץ עם רואה חשבון' },
  { section: 'bureaucracy', title: 'רואה חשבון' },
  { section: 'bureaucracy', title: 'פתיחת תיק במע"מ' },
  { section: 'bureaucracy', title: 'פתיחת תיק במס הכנסה ובביטוח לאומי' },
  { section: 'bureaucracy', title: 'חשבון בנק עסקי' },
  { section: 'bureaucracy', title: 'חוזה שכירות למקום' },
  { section: 'bureaucracy', title: 'רישיון עסק מהמועצה' },
  { section: 'bureaucracy', title: 'אישור משרד הבריאות' },
  { section: 'bureaucracy', title: 'אישור כיבוי אש' },
  { section: 'bureaucracy', title: 'תעודת כשרות (בד"ץ / לנדא)' },
  { section: 'bureaucracy', title: 'ביטוח עסק' },
  { section: 'bureaucracy', title: 'העברת חשמל, מים וארנונה על שם העסק' },

  // ---- תפריט ----
  { section: 'menu', title: 'קרואסון חמאה', data: { unit_cost: 0, price: 0, category: 'מאפים' } },
  { section: 'menu', title: 'לחם מחמצת', data: { unit_cost: 0, price: 0, category: 'לחמים' } },
  { section: 'menu', title: 'רוגלך שוקולד', data: { unit_cost: 0, price: 0, category: 'מאפים' } },
  { section: 'menu', title: 'בורקס גבינה', data: { unit_cost: 0, price: 0, category: 'מאפים' } },
  { section: 'menu', title: 'קפה הפוך', data: { unit_cost: 0, price: 0, category: 'קפה' } },
  { section: 'menu', title: 'אספרסו', data: { unit_cost: 0, price: 0, category: 'קפה' } },
];
