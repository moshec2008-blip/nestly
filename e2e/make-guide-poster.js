const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  await p.setContent(`<body style="margin:0;background:#1f2340;color:#fbf6ea;font-family:system-ui,sans-serif;direction:rtl;height:844px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:18px;padding:0 28px;box-sizing:border-box">
  <div style="font-size:15px;letter-spacing:.5px;color:#c9a227;font-weight:700">סרטון הדרכה · 30 שניות</div>
  <div style="font-size:34px;font-weight:800;line-height:1.25">איך סורקים קבלה<br>ב־Nestly?</div>
  <div style="font-size:17px;opacity:.85;line-height:1.5">שלושה צעדים: סורקים, בודקים ומאשרים, והמוצרים מחכים לקנייה הבאה</div>
  <div style="margin-top:12px;font-size:14px;opacity:.7">🔇 הסרטון בלי קול. הכיתובים על המסך מסבירים הכול</div></body>`);
  await p.screenshot({ path: '/home/user/moshec2008-blip/nestly/public/guide/scan-receipt-poster.jpg', type: 'jpeg', quality: 80 });
  await b.close();
})();
