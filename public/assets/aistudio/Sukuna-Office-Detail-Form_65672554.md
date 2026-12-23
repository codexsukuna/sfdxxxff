# SUKUNA SOFTWARE COMPANY — APP DETAIL FORM / FULL SPECIFICATION

> Ye form kisi bhi developer ya AI ko de do. Isi ke hisaab se app banana hai.
> Kuch bhi is form se bahar apni marzi se mat jodo. Jo cheez "NAHI" likhi hai, wo bilkul nahi chahiye.

---

## 1. APP KYA HAI

- Ek Android APK hai. Naam: **Sukuna Software Company** (package: `com.sukunadev.office`)
- Ye ek **virtual software company** hai. User boss hai, 14 AI agent uske employee hain.
- Company ka ek hi bada goal hai: **ek neural network banana jo photo dekh kar chhoti-chhoti details scan karke jagah (location) pehchane, aur saath mein chat bhi kare.**
- Phone par sirf office dikhega aur control hoga. Asli kaam (training, coding, dataset processing) **GitHub Codespace ya VPS** par hoga.
- Target phone: **Vivo V2030, Android 12, Snapdragon 665, 8GB RAM, landscape mode.** App is phone par bina lag chalna chahiye.

## 2. SABSE ZAROORI UI RULE (yahi sabse zyada galat hua hai)

1. **Office ek chhota sa fixed box hai.** Poora office ek hi box/scene ke andar banta hai, aur wo box screen ke beech mein fit ho jata hai. Andar ki har cheez — desk, agent, monitor, board — **chhoti-chhoti** dikhti hai, jaise upar se poora office ek saath dikh raha ho (top-down view).
2. Iske liye **Canvas** use karo: ek fixed world size rakho (jaise **1280×720**), phir `fitScale = min(screenWidth/1280, screenHeight/720)` se poore box ko screen mein fit karo. Box ke bahar khaali dark jagah rahegi, ye sahi hai.
3. **Kuch bhi screen se bahar nahi katna chahiye.** Koi scroll nahi. Koi bada zoom nahi.
4. Design **saaf aur crisp** ho — vector shapes, saaf text. Fate hue pixel, dhundli image, website ke screenshot jaisa look **bilkul nahi**.
5. **Lag bilkul nahi.** Canvas sirf tab redraw ho jab agent chal raha ho ya kuch badla ho. Har frame poora scene dobara mat banao. Heavy shadow/blur mat lagao.
6. **YouTube, Instagram, Reels, trending, script, video** — ye sab is app mein **bilkul nahi** hai. Ye software company hai, content company nahi.
7. Agar WebView use karo to ye setting lazmi hai, warna sab bada zoom dikhega:
   `setUseWideViewPort(true)`, `setLoadWithOverviewMode(true)`, `setSupportZoom(false)`, `setTextZoom(100)`, fullscreen theme (koi title bar nahi), landscape lock.

## 3. APP KHULNE KA FLOW

1. **Pehli baar app khule to sabse pehle GitHub token paste karne ki screen aaye.** Ek saaf chhota card: logo, "Sukuna Software Company", ek line samjhaya hua, token paste box, repo ka naam (default `sukuna-office-data`), public/private checkbox, aur bada **"Connect Karo · Office Kholo"** button. Poora card ek screen mein dikhe, button kata hua na ho.
2. Token paste karke Connect dabate hi: app GitHub se connect kare, repo na ho to khud banaye, data save kare, aur **seedha office khul jaye**.
3. Agli baar app khule to token dobara na mange — seedha office khule.
4. **Office screen par sirf office dikhega.** Upar ek patli si top bar: company naam, shift badge (Din/Raat), time, aur sirf 3 button — **Kaam Chalao, Shift Badlo, Settings**.
5. Baaki saari cheezein **Settings button** ke andar drawer mein hongi. Office ke upar koi panel, list ya form nahi khula rahega.

## 4. OFFICE SCENE (box ke andar kya-kya dikhega)

- Beige/cream rang ka floor, halki tile lines.
- **Sirf 7 desk.** Upar wali line mein 4 desk, neeche wali line mein 3 desk.
- Har desk par: monitor (usme agent ka **current kaam** likha dikhe + code jaisi rang-birangi lines), keyboard, chai ka mug.
- Har desk ke paas agent baitha dikhe — chhota sa saaf character: sir, baal, rang-birangi shirt. Har agent ka shirt rang alag.
- Desk ke neeche **naam ki chhoti patti**: `Naam · Role` (jaise `Kabir · CEO`).
- Naam patti ke neeche chhoti si **energy bar**.
- Beech/neeche mein **meeting table**.
- Kone mein **vending machine**: Chai 5 coins, Biscuit 8, Samosa 12.
- Kono mein chhote **plants**.
- Deewar par 2 board: **Revenue Board** (total coins, best agent) aur **Training Board** (dataset kitni photo, Codespace state).
- Upar chhote zone label: CEO CABIN, DATA · DETAIL LAB, MODEL · TRAINING, DESIGN STUDIO, TESTING · QUALITY.
- Agent par tap karne se uske upar chhota speech bubble aaye: naam, role, energy.
- Raat shift mein poora office halka andhera (night theme) ho jaye.

## 5. AGENTS — 14 FIXED, KABHI NAYE NAHI BANENGE

Naam, chehra, role, mood, salary coins, yaad — sab permanent. App band karke kholo to wahi agent wahi haal mein mile.

**Din Shift (subah 9 – shaam 6), 7 seat:**
1. Kabir — CEO (+ HR ka kaam bhi)
2. Meera — Data Hunter (location wali images laati hai)
3. Arjun — Model Coder (neural network ki coding)
4. Zara — Detail Scanner (sign board, number plate, building style)
5. Dev — Trainer (training chalata hai)
6. Sana — Designer (app/office design)
7. Vikram — Tester + Quality (Telegram bot par photo test, galat jawab pakadna)

**Raat Shift (raat 9 – subah 6), wahi 7 seat:**
8. Rohan — Night Manager (+ HR)
9. Priya — Data Hunter
10. Aman — Model Coder
11. Kavita — Language Expert (sign board ki bhasha: Hindi, Marathi, Tamil, Urdu)
12. Rahul — Trainer
13. Neha — Memory Librarian (purana data saaf, duplicate hatana, yaad sambhalna)
14. Sameer — Quality Auditor + Accountant (galat jawab, coins/score ginna)

Extra role (HR, Accountant, Map Expert, Security) ke liye naye agent **nahi** banenge — ye kaam inhi 14 mein baante jayenge. Security ka matlab: private photo/ghar ki location wala data system khud rok de.

## 6. OFFICE LIFE (zinda lagna chahiye)

- **Shift badlo** dabane par din wale 7 agent uth kar meeting table ke paas aayein, handover karein ("bacha kaam log mein hai"), phir raat wale 7 unhi seat par baith jayein. Chalne ki smooth animation ho.
- **Kaam Chalao** dabane par kaam desk-desk ghoome, agent chal kar agle ki desk tak jaye:
  Meera/Priya photo laye → Zara/Kavita detail scan kare → Arjun/Aman code kare → Dev/Rahul training queue mein dale → Vikram/Sameer test + quality score de → Kabir/Rohan final approve kare.
  Har step par speech bubble, log entry, +10 coins, energy kam, mood badhe.
- **Vending machine:** selected agent chal kar machine tak jaye, coins kat kar chai/biscuit/samosa le, energy badhe.
- **Mood/Energy meter:** zyada kaam = energy kam. Chhutti dene se mood/energy full. Team trip se sabka mood full, photo board par lage.
- Coins sirf **internal points** hain. Asli paisa/revenue kabhi mat dikhao. Fake accuracy kabhi mat dikhao — training na chali ho to board par sach likho.

## 7. SETTINGS DRAWER (upar wale button se khule)

Isme ye sab hoga, office ke upar nahi:
- **GitHub:** token badalna, repo ka naam, public/private, Connect, Repo Me Save.
- **Codespace:** state, kitna chala (core-hour), andaaza bacha limit, Codespace Check, Codespace Banao/Start.
- **Data Restore:** `owner/repo` ya GitHub link dal kar saara data wapas lana.
- **Telegram Bot Token** dalne ka box.
- **AI API Key** dalne ka box (bade model ke liye).
- **Selected Agent:** coins/mood/energy/kaam, Chai/Biscuit/Samosa, Chhutti, Team Trip.
- **Photo Dataset:** photo chuno, City/Area label likho, detail checkbox (Sign board / Plate / Bhasha / Building), save karo.
- **ZIP Export** button.
- **Office Log:** har kaam ki time ke saath entry.

## 8. GITHUB SYSTEM (ye app ka dil hai)

- User sirf **GitHub token paste** karega. Baaki sab automatic hoga.
- Token classic ho to permission: **`repo` + `codespace`**.
- Connect par app ye kare:
  1. `GET /user` — token sahi hai ya nahi, username lo.
  2. `GET /repos/{owner}/sukuna-office-data` — repo hai to use karo.
  3. Repo na ho to `POST /user/repos` se khud banao (default **private**; public sirf user checkbox tick kare to, aur warning dikhao ki data sabko dikhega).
  4. Saara data repo ki **`state.json`** file mein save karo (`PUT /repos/{owner}/{repo}/contents/state.json`, purani file ka `sha` dekar update).
- **Auto-save:** har badlav ke kuch second baad aur har 5 minute mein data repo mein save hota rahe.
- **Codespace:** `GET /user/codespaces` se check karo. Na ho to `POST /repos/{owner}/{repo}/codespaces` se banao (idle timeout 30 minute). Band ho to `POST /user/codespaces/{name}/start` se start karo.
- **Limit ki nigrani:** app har **60 second** mein Codespace check kare. GitHub API exact bacha quota nahi deta, isliye app Codespace ke chalne ka time × core gin kar **andaaza** dikhaye (free limit default 120 core-hour/month). Limit khatm hone wala ho (10% se kam bache) to pehle data repo mein save karo, phir `POST /user/codespaces/{name}/stop` se Codespace rok do, taaki bill na bane.
- **Restore:** repo public ho to dusra account/link se bhi `state.json` padh kar saara data (agents, coins, dataset, log) wapas aa jaye. Account badalna ho to naya token dal kar restore ho jaye.
- **Security (lazmi):** GitHub token, Telegram bot token aur API key sirf phone ke andar rahenge. Ye kabhi repo, ZIP, log ya screenshot mein nahi jayenge. User se token chat mein kabhi mat mango.

## 9. DATA FORMAT (`state.json`)

```json
{
  "shift": "day",
  "sel": 0,
  "agents": { "Kabir": {"coins": 50, "mood": 80, "energy": 85, "done": 0} },
  "dataset": [
    {"file": "photo.jpg", "size": 123456, "label": "Jaipur, Rajasthan",
     "details": ["sign", "plate", "language"], "addedAt": "ISO-date", "shift": "day"}
  ],
  "logs": ["9:40 pm — Kabir ne final report approve ki."],
  "gh": {"owner": "username", "repo": "sukuna-office-data",
         "used": 0.0, "lastCheck": 0, "csName": "", "csState": ""}
}
```

ZIP export mein ye filein hon: `README.txt`, `state.json`, `dataset.json`, `logs.txt`. ZIP Download folder mein save ho.

## 10. DIMAAG KA SYSTEM (Phase 2 — Codespace/VPS par)

- **Needle (Cactus Needle 3, 8–29 MB):** phone ke andar chalne wala chhota model. Kaam: tool chalana, data nikalna, search/matching. Ye chatbot nahi hai aur photo nahi dekhta. Har agent ka **tool-router** yahi hoga — ek hi model, 14 agent ke alag-alag tool set.
- **Paperclip jaisa layer:** company chalane wala system — org chart, task ticket, budget/coins, heartbeat (agent ko jagana), approval. Ye khud sochta/code nahi likhta, sirf manager hai. VPS/Codespace par chalega.
- **Coding model:** har agent ke paas apna chhota coding model hone ka ehsaas ho — apna prompt, apni yaad, apna workspace, apni git branch. Lekin asal mein VPS par **ek shared chhota coding model (0.5B–1.5B, jaise Qwen2.5-Coder)** chalega, kyunki 10 million parameter wala model code likh hi nahi sakta aur 14 copy RAM waste karegi. Mushkil coding bade API model se hogi (user apni API key dalega).
- **Vision model:** photo dekhne ke liye alag. Scratch se neural network **nahi** banega — ready pretrained vision encoder (CLIP/DINO type) ke upar apna classifier train hoga. Jawab city/area level par, confidence ke saath, "pata nahi" bolne ka option bhi. Exact jagah sirf famous landmark ya padhne layak sign board se.
- **Training** Codespace/VPS par chalegi. Codespace 24×7 free nahi chalta (idle par rukta hai, ek session max 12 ghante, free quota khatm hota hai, GPU nahi milta) — isliye kaam checkpoint karke band/start hone wala system banao. Sach mein 24×7 chahiye to VPS lagega.
- Dataset sirf apni/licensed photo ka, public jagah/city level. Kisi ke ghar/private location ka data kabhi train nahi hoga.

## 11. KYA BILKUL NAHI CHAHIYE

- YouTube / Instagram / Reels / trending / script / video wala koi content nahi.
- Kisi dusre app ki UI copy nahi. Sirf style ka idea: chhota fitted office box, top-down view.
- Bada zoom, kata hua screen, scroll wala office nahi.
- Fate pixel, dhundla design, website screenshot jaisa look nahi.
- Lag nahi — Snapdragon 665 par smooth chale.
- Fake accuracy, fake revenue, fake "training ho gayi" nahi.
- Token/API key repo, ZIP ya log mein nahi.
- Free limit ghumane ke liye baar-baar naye GitHub account banane wala system nahi (ye GitHub ke rules ke against hai).

## 12. ACCEPTANCE TEST (ye sab pass ho tabhi app sahi hai)

1. App khulte hi token screen poori dikhe — token box, repo naam, Connect button, kuch kata na ho.
2. Token paste + Connect par repo khud bane aur office khul jaye.
3. Office ek chhote box mein poora dikhe — 7 desk, 7 agent, naam patti, meeting table, vending, dono board. Kuch screen se bahar na ho.
4. Shift Badlo par agent chal kar handover karein aur raat wali team baith jaye, office andhera ho jaye.
5. Kaam Chalao par kaam desk-desk ghoome, coins/energy/log badle.
6. Settings drawer khule, usme GitHub, Codespace, bot token, API key, dataset, ZIP, log sab mile.
7. Codespace Banao dabane par Codespace bane/start ho, state dikhe.
8. App band karke kholo to wahi agent, wahi coins/mood mile. Token dobara na mange.
9. Repo link dal kar dusre phone/account par data restore ho jaye.
10. ZIP export Download folder mein aaye, usme token/API key na ho.
11. Poora app bina lag chale, screenshot mein sab saaf aur crisp dikhe.

---

*Note: Isi spec par ek koshish `SukunaOffice.apk` v3.0.0 ke naam se bani hui hai (package `com.sukunadev.office`). Naya banane wala chahe to use dekh kar galtiyan sudhar sakta hai, lekin UI is form ke hisaab se hi honi chahiye.*
