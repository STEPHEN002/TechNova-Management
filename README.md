# TechNova management system

## One-time setup
1. Google Sheet: upload the Excel template, Save as Google Sheets, fill in products and service prices.
2. Extensions > Apps Script: paste apps-script/Code.gs, save, run `setup` once.
3. Project Settings > Script properties: ACCESS_KEY (attendant password) and ADMIN_CODE (admin code). Use long values.
4. Deploy > New deployment > Web app (Execute as: Me, Access: Anyone). Copy the /exec URL.
5. Paste that URL into js/config.js, then upload the whole folder to GitHub Pages.

## Daily use
- Attendant opens the site, signs in with ACCESS_KEY once per device and stays signed in until Sign out.
- Admin uses the Admin button and ADMIN_CODE, checked by Google. Admin needs internet.
- Part payments: the attendant must enter the customer name and phone. The sale appears under Unpaid balances, where later payments are recorded. Payments count as income on the day received.

## Security
Keep ACCESS_KEY and ADMIN_CODE out of GitHub. Wrong passwords lock out after 10 tries (admin: 5) for 10 minutes. Change ACCESS_KEY in Script properties if someone leaves.
