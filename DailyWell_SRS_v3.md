# Software Requirements Specification (SRS) — DailyWell_SRS_v3

**ชื่อระบบและแอปพลิเคชัน:** DailyWell (รองรับบริบทร้านค้า `SHP-DAILYWELL` และ `SHP-BHOUSE` / Bestie's house)

**เวอร์ชันเอกสาร:** `v3.2` (อัปเดตต่อจาก `DailyWell_SRS_v2` โดยอ้างอิง **`DailyWell — คู่มือระบบการออกแบบ (Design System v2.0)`**, กำหนดสิทธิ์การตั้งค่าธีมเว็บเฉพาะ **`OWNER`** ของร้านเท่านั้น และเพิ่มความต้องการด้านการสร้างและจัดการ **แพ็กเกจโปรโมชันสินค้า** เช่น การจับคู่สินค้าแล้วลดราคา และการขายแบบ 2 แถม 1)

**สาขาตั้งต้น:** `BR-01` (อำเภอเมืองสุพรรณบุรี) และ `BR-02` (มหาวิทยาลัยเกษตรศาสตร์ วิทยาเขตกำแพงแสน) รองรับการดูแยกสาขาและรวมภาพรวม (`ALL` / `CONSOLIDATED`)

## 1. บทนำและวัตถุประสงค์ของระบบ

### 1.1 วัตถุประสงค์ของเอกสาร

เอกสารฉบับนี้กำหนดความต้องการซอฟต์แวร์ (Software Requirements Specification — SRS) เวอร์ชัน **`v3`** สำหรับระบบ **DailyWell** ที่ผสานโมเดลการดำเนินงานและการเงินของ **Bestie's house (BHouse)** และ **Daily Well** เข้ากับระบบการออกแบบมาตรฐาน **`DailyWell — คู่มือระบบการออกแบบ (Design System v2.0)`** โดยคงความต้องการระบบเดิมทั้งหมดจาก `DailyWell_SRS_v1` และ `DailyWell_SRS_v2` ไว้อย่างครบถ้วน

### 1.2 ขอบเขตผลิตภัณฑ์ (3 ส่วนหลัก)

1. **Backend REST API (`/api/v1`):** ศูนย์กลางข้อมูล ตรรกะธุรกิจ การยืนยันตัวตน (Google Sign-In / OAuth 2.0 / OIDC, PIN, RBAC) โควตาแพ็กเกจ นโยบายการลบข้อมูล กฎตรวจสอบก่อน Import (`VAL-01` ถึง `VAL-39`) การคำนวณต้นทุน/GP%/BEP การจัดการแพ็กเกจโปรโมชันสินค้า (จับคู่ลดราคา / 2 แถม 1) การตัดสต็อก/BOM สมาชิก/แต้ม/แพ็กเกจ ออเดอร์เดลิเวอรี การแจ้งเตือนโอนเงิน การส่งออก CSV การจัดการธีม/พรีวิว และการทำงานร่วมกับฐานข้อมูล/ไฟล์ Excel

2. **Store Management Web App / PWA (iPadOS & Desktop):** แบ่งเป็นส่วนหน้าบ้าน (**Front-of-House / POS**) และส่วนหลังบ้าน (**Back-of-House**) ใช้ระบบการออกแบบตาม `Design System v2.0`

3. **Customer Portal (LINE OA & LINE LIFF):** หน้าร้านและบัตรสมาชิกดิจิทัลฝั่งลูกค้า รองรับการตรวจสอบตะกร้า (`10_Customer_Order_Review`) โปรโมชันแพ็กเกจสินค้า ข้อมูลบัญชีโอนเงินรายสาขา (`11_Branch_Payment_Accounts`) และการโหลดธีมสีของร้านอัตโนมัติ

## 2. เกณฑ์การดำเนินงานและการเงินตั้งต้น

* **แบรนด์และร้านค้า:** Bestie's house คาเฟ่ไอติมโฮมเมด / BHouse (`SHP-BHOUSE`) และ Daily Well (`SHP-DAILYWELL`)

* **สาขาตั้งต้น:**

  * `BR-01`: 86 ม.4 สนามชัย อ.เมือง จ.สุพรรณบุรี 72000 | โทร. 082 921 9912 | เปิดทุกวัน 10:00 AM – 6:30 PM

  * `BR-02`: มหาวิทยาลัยเกษตรศาสตร์ วิทยาเขตกำแพงแสน | เปิดทุกวัน 10:00 AM – 6:30 PM (ปรับแต่งตามสาขาได้)

* **แคตตาล็อกและเกณฑ์ต้นทุน:** รองรับ 89 รายการวัตถุดิบ/บรรจุภัณฑ์ และ 73 เมนูขายปลีก (ขยายเป็น 79 SKUs, สูตร BOM 307 บรรทัด และ 52 รายการในเทมเพลต Import v16) ราคาขายเฉลี่ยเป้าหมาย `65.00` บาท น้ำสลัด/น้ำจิ้ม `@ 59.00` บาท Target `GP%` `49.47%` (`Variable Cost %` `50.53%`) สัดส่วนภาชนะตั้งต้น Box `60%` `@ 75` บาท และ Cup/Bottle `40%` `@ 50` บาท

* **CAPEX และค่าเสื่อมราคา:** CAPEX มาตรฐาน `102,000.00` บาท, CAPEX กรอบประหยัด `37,000.00` บาท, ค่าเสื่อมราคา `1,033.33` บาท/เดือน (`12,400.00` บาท/ปี)

* **ปฏิทินรอบปีการศึกษา 12 เดือน (`216` วันเปิดขาย/ปี):**

  * **เปิดเทอมปกติ (8 เดือน: ก.ค.–ต.ค., ธ.ค.–มี.ค.):** `22` วัน/เดือน | เป้าขาย `11,007.00` บาท/วัน (`242,154.00` บาท/เดือน) | Cash OPEX `53,000.00` บาท/เดือน (ค่าเช่า/น้ำไฟ `20,000.00` + ค่าแรง `33,000.00`) | Total OPEX `54,033.33` บาท/เดือน | BEP `109,213.65` บาท/เดือน (`4,964.26` บาท/วัน รวมค่าเสื่อม; `4,869.32` บาท/วัน Cash BEP)

  * **ซัมเมอร์ (2 เดือน: เม.ย.–พ.ค.):** `20` วัน/เดือน | เป้าขาย `3,522.24` บาท/วัน (`70,444.80` บาท/เดือน) | Cash OPEX `33,000.00` บาท/เดือน (ค่าเช่า/น้ำไฟ `18,000.00` + ค่าแรง `15,000.00`) | Total OPEX `34,033.33` บาท/เดือน | BEP `68,789.10` บาท/เดือน (`3,439.46` บาท/วัน รวมค่าเสื่อม; `3,335.03` บาท/วัน Cash BEP)

  * **ปิดเทอมหยุดขาย (2 เดือน: พ.ย., มิ.ย.):** `0` วัน/เดือน | ยอดขาย `0.00` บาท | Cash OPEX `16,000.00` บาท/เดือน | Total OPEX `17,033.33` บาท/เดือน

* **ภาพรวมรายปีและเป้ากำไร:** รายได้รวมทั้งปี `2,078,121.60` บาท (เฉลี่ย `173,176.80` บาท/เดือน), EBITDA `506,148.28` บาท, EBIT `493,748.32` บาท, กระแสเงินสดสะสมปลายปี `404,148.28` บาท คืนทุนในเดือนที่ 2 และจำลอง 4 แนวทางสู่เป้ากำไรสุทธิ `100,000.00` บาท/เดือน ในช่วงเปิดเทอม

* **เงินสำรองปิดเทอม 2 เดือน:** กันเงินสำรองสำหรับช่วงปิดเทอม 2 เดือนที่ร้านหยุดขายล่วงหน้าเนื่องจากค่าใช้จ่ายรายเดือนยังเดินต่อเนื่อง

## 3. Design System และการตั้งค่าธีม (อ้างอิง Design System v2.0)

### 3.1 มาตรฐาน Design System และสิทธิ์การตั้งค่าธีมเว็บ

ระบบทุกหน้าจอ (`Store PWA หน้าบ้าน/หลังบ้าน` และ `LINE OA / LIFF`) ต้องใช้ **`DailyWell — คู่มือระบบการออกแบบ (Design System v2.0)`** เป็นมาตรฐานหลัก ภายใต้แนวคิด **Clean Modern Botanical & Soft Dimensionality** โดยคงชุดสี Warm Minimalism ของ BHouse (`#795b57`, `#fffaf6`, `#594541`, `#a56d76`, `#f2c8c4`, `#9c8580`) ไว้เป็นตัวเลือก Preset ชุดสี Primary

* **ข้อกำหนดสิทธิ์การตั้งค่าธีมเว็บ:** การแก้ไข ปรับแต่ง รีเซ็ต หรือบันทึก/สลับ/คัดลอก Preset ของ **ธีมเว็บ** (โหมดสว่าง/มืด ชุดสี Primary/Secondary ขนาดและสีตัวอักษร ความโค้งมน แสงเงา และมิติชั้นเชิงของร้าน) **สงวนสิทธิ์ให้เฉพาะเจ้าของร้าน (`OWNER`) ของร้านนั้นเท่านั้น** (`MANAGER`, `CASHIER` และ `KITCHEN_PREP` ดูการแสดงผลตามธีมที่ `OWNER` กำหนดไว้ได้เท่านั้น และไม่สามารถแก้ไขหรือบันทึกการตั้งค่าธีมเว็บได้ ส่วน `SUPER_ADMIN` ดูแลเฉพาะระดับแพลตฟอร์ม/นโยบายกลางโดยไม่แก้ไขธีมร้านแทน `OWNER`)

### 3.2 ชุดสีและ Semantic Tokens

1. **Primary Color Scale & Multi-Set Support:**

   * รองรับการสลับชุดสี Primary (`Emerald Default`, `BHouse Warm`, `Ocean Mint`, `Warm Amber`) และการสร้างชุดสี `--brand-50` ถึง `--brand-950` อัตโนมัติจากสีฐาน (`Custom Base`)

   * ค่าเริ่มต้นคือ **Emerald Default** (`#E4FFEA` ถึง `#00280E`) และกำหนด **`--brand-400` (`#50C878`)** เป็นสี **Primary (`--accent`)** เริ่มต้น

2. **Secondary Color (`--cut-accent`):**

   * ค่าเริ่มต้นคือ **`#DFB7A5`** ใช้สำหรับเส้นตัดขอบด้านซ้ายของกล่องข้อมูลย่อย เส้นคั่น `dw-cut-rule` ป้ายกำกับ `dw-cut-tag` และฐาน 3 มิติของปุ่มกดหลัก

   * รองรับการเลือกเฉดสีรองสำรอง (`#E7C5B5`, `#D4A38C`, `#C28B72`) หรือกำหนดรหัสสีเองผ่าน Color Picker และคำนวณเงาอบอุ่น `--brown-shadow-soft` / `--brown-shadow-faint`

3. **โหมดสว่างและโหมดมืด (Light & Dark Mode Surfaces):**

   * **โหมดสว่าง (`data-theme="light"`):** ใช้พื้นหลังโปร่งอ่อนสบายตา (`--bg-app: color-mix(in srgb, var(--brand-50) 12%, #FFFFFF)`, `--bg-surface: #FFFFFF`, `--bg-subtle: color-mix(in srgb, var(--brand-50) 34%, #FFFFFF)`)

   * **โหมดมืด (`data-theme="dark"`):** ใช้พื้นหลังเข้มลึกคมชัด (`--bg-app: color-mix(in srgb, var(--brand-950) 45%, #020403)`, `--bg-surface: color-mix(in srgb, var(--brand-950) 78%, #040806)`, `--bg-subtle: color-mix(in srgb, var(--brand-900) 58%, #060B08)`)

   * สีตัวอักษรบนปุ่ม Primary (`--on-accent`) คำนวณค่าความสว่างอัตโนมัติเพื่อให้อ่านง่าย

### 3.3 การตั้งค่าขนาดและสีตัวอักษร (Typography & Text Color)

* **ฟอนต์หลัก:** `"IBM Plex Sans Thai", "Prompt", "Inter", sans-serif`

* **ขนาดตัวอักษรทั้งระบบ (`--base-font-size`):** รองรับ 4 ระดับ ได้แก่ `14px` (กะทัดรัด), `16px` (มาตรฐาน — ค่าเริ่มต้น), `18px` (อ่านง่ายขึ้น) และ `20px` (ขนาดใหญ่)

* **สีตัวอักษร:** รองรับการปรับสีตัวอักษรหลัก (`--text-primary`) และสีตัวอักษรรอง (`--text-secondary`) แยกอิสระ พร้อมปุ่ม **"อัตโนมัติ"** เพื่อคืนค่าสีให้สอดคล้องกับโหมดสว่าง/มืดและชุดสี Primary ปัจจุบัน

### 3.4 มิติ รัศมีความโค้ง แสงเงา หน้าตั้งค่าธีม และ Live Preview

* **ความโค้งมน (`--radius-card` / `--radius-elem`):** รองรับ `8px/6px`, `12px/9px`, `14px/10px` (ค่าเริ่มต้น) และ `16px/12px`

* **มิติชั้นเชิงและแสงเงา:** รองรับระยะยกตัว (`--depth-lift: 0px–8px`), ชั้นการ์ดซ้อน (`dw-stacked`), เส้นขอบสว่างด้านบน (`--rim-light`) และโหมดแสงเงา (`soft`, `gentle`, `none`)

* **หน้าตั้งค่าธีมและพรีวิวสด (Theme Settings & Live Preview):**

  * **เฉพาะเจ้าของร้าน (`OWNER`) ของร้านเท่านั้น** ที่มีสิทธิ์เข้าถึงโหมดแก้ไขบนหน้าตั้งค่าธีมเว็บ (ปรับโหมดสว่าง/มืด ชุดสี Primary/Secondary ขนาดและสีตัวอักษร ความโค้งมน แสงเงา ระดับมิติชั้นเชิง กด **"รีเซ็ตค่าเริ่มต้น"** หรือ **"บันทึกการตั้งค่าธีม"** และจัดการ/สลับ/คัดลอก Preset ข้ามสาขา) หากผู้ใช้เป็นบทบาทอื่นให้ล็อก/ปิดการแก้ไขและแจ้งว่าตั้งค่าธีมเว็บได้เฉพาะ `OWNER` ของร้านเท่านั้น

  * หน้าต่าง **Live Preview** ต้องแสดงการ์ดสรุปยอดขายวันนี้ เทียบเป้าขายรายวัน (`฿11,007.00`), `% GP` เป้าหมาย (`49.47%`), แถบความคืบหน้า, ปุ่มแอ็กชัน และป้ายบริบทสาขา (`BR-01`, `BR-02`, `ALL`) แบบเรียลไทม์

* **คลัง Form Input ครบทุกประเภท:** รองรับองค์ประกอบฟอร์มตาม `Design System v2.0` ทั้ง Text, Search (พร้อมปุ่มล้าง), Currency `฿` & Number, Touch Quantity Stepper (`−`/`+`), Password/PIN (พร้อมปุ่มสลับแสดง/ซ่อน), Select, Date/Time, Image Path URL (ตามกฎ `VAL-34` / `VAL-35` พร้อมพรีวิวรูป), Textarea (พร้อมตัวนับตัวอักษร), Radio Cards, Checkboxes, Toggle Switches, Range Slider (`% Yield`) และสถานะ Valid / Error / Disabled

## 4. ความต้องการเชิงฟังก์ชัน (Functional Requirements)

### 4.1 Multi-Tenant, Google Sign-In, RBAC, Super Admin, แพ็กเกจ และนโยบายลบข้อมูล

* รองรับการสมัครสร้างร้านค้าใหม่ (`shop_code` / `shop_slug`) แยกข้อมูลทุกระดับระหว่างร้านค้า จัดการสถานะ (`ACTIVE`, `TRIAL`, `SUSPENDED`) และใช้ **Soft Delete** (`is_deleted`, `deleted_at`, `deleted_by`) เป็นค่าเริ่มต้นควบคู่กับ **Audit Log** (การลบถาวร Hard Delete สงวนสิทธิ์เฉพาะ `SUPER_ADMIN`)

* รองรับ Google Sign-In / OAuth 2.0 / OIDC (`google_sub`, `google_email`), บัญชี/รหัสผ่าน, รหัส PIN ล็อกหน้าจอ/สลับกะ การอัปเดต `last_login_at` การระงับบัญชี และบังคับออกจากระบบ

* บังคับสิทธิ์ตามบทบาท (`SUPER_ADMIN`, `OWNER`, `MANAGER`, `CASHIER`, `KITCHEN_PREP`) โดยตั้งค่าธีมเว็บได้เฉพาะ **`OWNER`** ของร้านเท่านั้น และซ่อนข้อมูลกำไรสุทธิ ต้นทุนเชิงลึก และการตั้งค่าแพ็กเกจ/ลบข้อมูลร้านจาก `CASHIER`

* แสดงแดชบอร์ด `SUPER_ADMIN` สำหรับตรวจสอบทุกร้านค้า สถานะการชำระเงิน วันเริ่มใช้งาน วันหมดอายุ จำนวนวันที่เหลือ สถานะแจ้งเตือนวันหมดอายุ (หมดอายุแล้ว หรือใกล้หมดอายุภายใน $\le 14$ วัน) และสัดส่วนการใช้งานจริงเทียบโควตา (สาขา พนักงาน บิลรายเดือน เมนู SKU และบรรทัดสูตร BOM)

* รองรับแพ็กเกจ `PLN-FREE`, `PLN-BASIC`, `PLN-STANDARD`, `PLN-PREMIUM` และแพลนพิเศษ `PLN-BHOUSE-ALL` / `PLN-BHOUSE-VIP` (`0.00` บาท/เดือน, `ADMIN_GRANTED_FREE`, `EXEMPT_ADMIN_PLAN` กำหนดได้เฉพาะจากหลังบ้าน/ผู้ดูแลระบบพร้อมบันทึก Audit Log)

* ติดตาม `last_login_at` แยกตาม `shop_code` สำหรับนโยบายลบข้อมูลเมื่อไม่ล็อกอินเกิน 3 เดือน พร้อมแจ้งเตือนล่วงหน้า **30, 14, 7 และ 1 วัน (24 ชั่วโมง)** ทางอีเมล Google ของ Owner และในระบบ โดยยกเว้นการลบข้อมูลอัตโนมัติสำหรับแพลนที่ชำระเงินแล้วและสถานะการชำระเงินยังมีผล รวมถึงแพลนพิเศษที่ได้รับข้อยกเว้น

### 4.2 การนำเข้า/ส่งออก/ซิงก์/สำรองข้อมูล Excel (`VAL-01` ถึง `VAL-39`)

* รองรับการนำเข้า/ส่งออก/ซิงก์/สำรองไฟล์ Excel ประจำบริษัท (เช่น `BHouse_DailyWell_Web_Import_Template_v16.xlsx`) โดยสร้างไฟล์สำรองก่อนเขียนทับทุกครั้งและบันทึก `Audit Log`

* ประมวลผลกฎตรวจสอบก่อนนำเข้า `VAL-01` ถึง `VAL-39` โดยแยกความรุนแรงเป็นระดับ **`BLOCK`** (ปฏิเสธแถวหรือทั้งไฟล์เมื่อผิดเกณฑ์ เช่น รหัสซ้ำ อ้างอิงรหัสไม่ตรง โควตาเกิน ค่าติดลบ `% Yield` นอกช่วง `1%–100%` หรือระบุรูปภาพที่ไม่ใช่ Path URL) และระดับ **`WARNING`** (แจ้งเตือนล่วงหน้า เช่น `% GP` ต่ำกว่าเกณฑ์ `49.47%` บิลใกล้เต็มโควตา หรือวันหมดอายุใกล้เข้ามา)

### 4.3 เมนู สูตร BOM ต้นทุน/% GP และสต็อกรายสาขา

* จัดการแคตตาล็อกวัตถุดิบ/บรรจุภัณฑ์ เมนูขายปลีก สูตร BOM และ `% waste` คำนวณต้นทุนต่อหน่วย กำไรขั้นต้น และ `% GP` เทียบเกณฑ์ `49.47%` พร้อมราคาแนะนำสำหรับ POS และเดลิเวอรี

* ตรวจสอบสต็อกรายสาขา (`BR-01`, `BR-02`) โอนย้ายสต็อกข้ามสาขา และตัดสต็อกวัตถุดิบจริงเมื่อยืนยันการขายหน้าร้าน ขายเดลิเวอรี หรือตัดสิทธิ์แพ็กเกจ

### 4.4 การสร้างและจัดการแพ็กเกจโปรโมชันสินค้า (Product Promotion Packages — จับคู่ลดราคา / 2 แถม 1)

* **การสร้างและกำหนดกติกาแพ็กเกจโปรโมชันสินค้า:** รองรับการสร้าง แก้ไข เปิด-ปิด และกำหนดช่วงเวลา/ฤดูกาล/สาขา (`BR-01`, `BR-02`, `ALL`) ของแพ็กเกจโปรโมชันสินค้า เช่น:

  1. **จับคู่สินค้าแล้วลดราคา (`BUNDLE_DISCOUNT`):** กำหนดชุดสินค้าที่ต้องจับคู่ (เช่น ระบุรหัสเมนู/หมวดหมู่ที่บังคับซื้อร่วมกัน) และรูปแบบส่วนลด (ลดเป็นจำนวนเงินคงที่ เช่น ชุดคู่ลด 15 บาท, ลดเป็นเปอร์เซ็นต์ หรือกำหนดราคาเหมาทั้งเซ็ต)

  2. **โปรโมชันซื้อครบแถมฟรี / 2 แถม 1 (`BUY_X_GET_Y_FREE`):** กำหนดเงื่อนไขจำนวนซื้อขั้นต่ำและจำนวนแถมฟรี (เช่น ซื้อ 2 แถม 1 หรือซื้อ 2 ชิ้น แถมชิ้นราคาต่ำสุด/ชิ้นที่กำหนดฟรี) สามารถเลือกได้ทั้งแบบ **แถมสินค้าเดียวกัน** หรือ **แถมสินค้าที่กำหนดไว้ในโปรโมชัน**

* **การคำนวณราคา ต้นทุน BOM และการตัดสต็อกจริง:**

  * คำนวณยอดส่วนลดโปรโมชัน (`PROMO_DISCOUNT` / `PKG_PROMO`) ในตะกร้าและหน้า `10_Customer_Order_Review` โดยอัตโนมัติและป้องกันยอดสุทธิ (`NET_TOTAL`) ติดลบ

  * เมื่อยืนยันบิลขาย ต้องคำนวณและ **ตัดสต็อกวัตถุดิบและบรรจุภัณฑ์ตามสูตร BOM ของทุกรายการสินค้าที่ขายและแถมฟรีจริง** (รวมถึงชิ้นที่แถมในโปรโมชัน 2 แถม 1 และบรรจุภัณฑ์ของชิ้นแถม)

  * แยกบันทึกมูลค่าส่วนลด/ต้นทุนของสินค้าแถมฟรีในรายงานโปรโมชันเพื่อไม่ให้บิดเบือนต้นทุนมาตรฐานของเมนูปกติและเกณฑ์ `GP%` (`49.47%`) รวมถึงแสดงโปรโมชันที่ใช้งานได้บน POS และ LINE LIFF

### 4.5 การตรวจสอบตะกร้า บัญชีโอนเงิน แจ้งเตือนโอนเข้า POS เดลิเวอรี ส่งออก CSV และปิดกะ Z-Report

* **ตรวจสอบตะกร้าและคำสั่งซื้อ (`10_Customer_Order_Review`):** แสดงรหัส/ชื่อเมนู หมวดหมู่ สาขา (`BR-01` / `BR-02`) รูปภาพสินค้า (`image_url`) ภาชนะ/รูปแบบเสิร์ฟ (`serving_unit`) และหมายเหตุพิเศษ รองรับ action รายบรรทัด (`KEEP`, `EDIT_QTY`, `REMOVE`) คำนวณ `SUBTOTAL`, `DISCOUNT`, `PKG_PROMO` (รองรับทั้งแพ็กเกจสมาชิกและแพ็กเกจโปรโมชันสินค้า เช่น จับคู่ลดราคา หรือ 2 แถม 1) และ `NET_TOTAL` (ป้องกันยอดติดลบ) เลือกวิธีชำระเงิน และออกใบสรุปรายการสั่งซื้อ (`Order Summary`) ที่พิมพ์หรือคัดลอกได้ทันที

* **บัญชีรับโอนและ QR พร้อมเพย์รายสาขา (`11_Branch_Payment_Accounts`):** แสดง QR พร้อมเพย์ หมายเลขพร้อมเพย์ ธนาคาร เลขบัญชี และชื่อบัญชีตามสาขาที่เลือกพร้อมปุ่มคัดลอกและแนบลงใน `Order Summary`

* **แจ้งเตือนเมื่อเงินโอนเข้า (Transfer Alert):** รองรับสถานะ `PENDING_TRANSFER` / `TRANSFER_RECEIVED` / `NOT_APPLICABLE`, เลขอ้างอิง/4 ตัวท้ายสลิป (`transfer_ref_no`), เวลาที่ได้รับเงิน (`transfer_received_at`), กล่องแจ้งเตือนมุมขวาบน (`Toast`), เสียงแจ้งเตือนแบบ 2 โทน (`playTransferChimeSound` ผ่าน Web Audio API พร้อมปุ่มเปิด/ปิดเสียง) และตารางประวัติการแจ้งเตือนเงินโอนเข้า (`transferHistoryTable` เรียงล่าสุดบนสุด พร้อมตัวนับจำนวนรายการและปุ่มล้างประวัติ)

* **บิลยืนยันแล้ววันนี้และส่งออก CSV (`exportConfirmedOrdersCsv()`):** แสดงตารางบิลที่ยืนยันแล้ววันนี้ตามสาขา (พร้อมปุ่มล้างบิลวันนี้และการอัปเดตยอดสรุป/ความคืบหน้ารายเดือนทันที) และส่งออกไฟล์ `.csv` แบบ **UTF-8 พร้อม BOM (`\uFEFF`)** ชื่อ `confirmed_orders_<สาขา>_<YYYYMMDD>.csv` คอลัมน์ `time, order_code, branch_code, customer_name, payment_method, net_total_thb` พร้อม Escape เครื่องหมายจุลภาคและอัญประกาศคู่

* **เดลิเวอรีและปิดกะ Z-Report:** รองรับออเดอร์ `LINE MAN วงใน` และ `GrabFood` (คำนวณ GP + 7% VAT และกระทบยอด) ค้นหาสมาชิกด้วยเบอร์โทร/รหัสสมาชิก สะสม/ใช้แต้ม ขาย/ตัดสิทธิ์แพ็กเกจข้ามสาขา และปิดกะสิ้นวัน (`Z-Report`) เทียบเป้าขายและ BEP ตามฤดูกาล

### 4.6 เครื่องพิมพ์ 58 มม. (`BT-58D`) และ LINE OA / LIFF

* รองรับเครื่องพิมพ์ความร้อนพกพา **EasyPrint Portable 58mm Bluetooth รุ่น BT-58D** (58 มม. / พื้นที่พิมพ์ \~48 มม. / ESC/POS & Monochrome Bitmap รองรับภาษาไทยและ `฿`) พร้อมระบบคิว แจ้งเตือนเมื่อหลุดการเชื่อมต่อ และ fallback สู่เบราว์เซอร์/iPadOS โดยใบปะหน้าเดลิเวอรีต้องไม่แสดง GP% และต้นทุนหลังบ้าน รวมถึงรองรับการสแกนบาร์โค้ด

* รองรับแอปพลิเคชันฝั่งลูกค้าบน **LINE OA / LINE LIFF** สำหรับสมัครและยืนยันตัวตนด้วย LINE โดยเก็บเบอร์โทรเป็นข้อมูลติดต่อที่ไม่ได้ยืนยัน บัตรสมาชิกดิจิทัล QR/บาร์โค้ด กระเป๋าแพ็กเกจ การแลกคูปอง/รางวัล (แยกต้นทุนโปรโมชันเพื่อไม่ให้บิดเบือน GP% ปกติ) หน้า `10_Customer_Order_Review` ข้อมูลสาขา/ฤดูกาล และการโหลดธีมสี/เทมเพลตของร้านอัตโนมัติ

## 5. ความต้องการเชิงคุณภาพ (Non-Functional Requirements)

* **ความพร้อมใช้งานและประสิทธิภาพ:** รองรับการทำงานบน iPadOS, Desktop และ LINE LIFF ได้อย่างลื่นไหล พร้อมการซิงก์และสำรองข้อมูลก่อนเขียนทับ

* **ความปลอดภัยและการตรวจสอบย้อนกลับ:** เข้ารหัสการเชื่อมต่อ SSL/TLS บังคับสิทธิ์ตาม RBAC (จำกัดการตั้งค่าธีมเว็บไว้เฉพาะ `OWNER` ของร้าน และซ่อนข้อมูลกำไร/ต้นทุนจาก `CASHIER`) บันทึก `audit_logs` ทุกการเปลี่ยนแปลงสำคัญ และใช้ Soft Delete เป็นค่าเริ่มต้น

* **ความสอดคล้องของ Design System:** การเปลี่ยนโหมดสว่าง/มืด ชุดสี Primary/Secondary ขนาด/สีตัวอักษร ความโค้งมน แสงเงา และมิติชั้นเชิง ต้องสะท้อนผลทันทีโดยไม่ทำลายความชัดเจนของข้อความ

## 6. โครงสร้างฐานข้อมูลหลักและ REST API (`/api/v1`)

### 6.1 ตารางฐานข้อมูลหลัก (รองรับ `is_deleted`, `deleted_at`, `deleted_by` และ Timestamps)

* `tenants_shops` / `tenants`, `plan_quotas` / `subscription_plans`, `branches`, `branch_payment_accounts`, `branch_seasonality_monthly` / `branch_opex_schedules`, `monthly_financial_actuals_and_cashflow`, `shop_users_rbac` / `users`, `user_branch_roles`, `audit_logs`

* `theme_presets` / `theme_template_presets` (เก็บ `theme_mode`, `primary_set`, `primary_token`, `primary_hex`, `secondary_token`, `secondary_hex`, `font_size_px`, `text_primary_hex`, `text_secondary_hex`, `radius_card`, `radius_elem`, `shadow_mode`, `depth_lift`, `branch_id`, `is_active`, `updated_by_owner_id`)

* `ingredients_catalog` / `master_items_89`, `menu_items` / `retail_menus_73`, `recipe_bom`, `branch_inventory`, `stock_movements`

* `product_promo_packages`, `product_promo_package_items` (รองรับแพ็กเกจโปรโมชันสินค้าแบบ `BUNDLE_DISCOUNT` จับคู่สินค้าแล้วลดราคา และ `BUY_X_GET_Y_FREE` เช่น 2 แถม 1 พร้อมระบุรายการสินค้าหลัก/สินค้าแถม ส่วนลด/ราคาเซ็ต ช่วงเวลา/ฤดูกาล และสาขา)

* `customer_order_reviews`, `customer_order_review_items`, `pos_shifts`, `pos_orders`, `pos_order_items`, `transfer_alert_logs`, `platform_fee_configs`, `delivery_orders`, `delivery_order_items`, `shift_z_reports`

* `members`, `point_rules`, `point_ledger` / `member_point_ledger`, `packages_master`, `member_packages`, `package_usage_logs`

* `printer_configs`, `print_jobs`, `import_validation_rules`, `excel_sync_jobs`

### 6.2 กลุ่ม REST API Endpoints (`/api/v1`)

* **Tenant, Super Admin, Auth, RBAC, แพ็กเกจ, นโยบายลบข้อมูล และธีม (แก้ไขธีมเฉพาะ `OWNER` ของร้าน):** `POST /api/v1/tenants`, `GET /api/v1/tenants/current`, `PATCH /api/v1/tenants/current`, `GET /api/v1/super-admin/tenants/overview`, `POST /api/v1/auth/google`, `POST /api/v1/auth/login`, `POST /api/v1/auth/switch-branch`, `GET /api/v1/tenants/current/plan-and-quota`, `POST /api/v1/tenants/current/plan/upgrade`, `GET /api/v1/tenants/current/purge-status`, `POST /api/v1/tenants/current/purge-warnings/dispatch`, `GET /api/v1/users`, `POST /api/v1/users`, `PATCH /api/v1/users/:id`, `GET /api/v1/audit-logs`, `GET /api/v1/themes/active`, `PUT /api/v1/themes/active` (`OWNER` only), `GET /api/v1/themes/presets`, `POST /api/v1/themes/presets` (`OWNER` only), `POST /api/v1/themes/reset-default` (`OWNER` only)

* **สาขา, บัญชีโอนเงิน, ฤดูกาล, แคตตาล็อก, BOM, แพ็กเกจโปรโมชันสินค้า และสต็อก:** `GET /api/v1/branches`, `POST /api/v1/branches`, `PATCH /api/v1/branches/:branch_id`, `GET /api/v1/branches/:branch_id/payment-accounts`, `PUT /api/v1/branches/:branch_id/payment-accounts`, `GET /api/v1/seasonality`, `PUT /api/v1/seasonality/bulk`, `GET /api/v1/menu-items`, `POST /api/v1/menu-items`, `PATCH /api/v1/menu-items/:id`, `GET /api/v1/menu-items/:id/bom`, `PUT /api/v1/menu-items/:id/bom`, `GET /api/v1/promo-packages`, `POST /api/v1/promo-packages`, `PATCH /api/v1/promo-packages/:id`, `POST /api/v1/promo-packages/evaluate`, `GET /api/v1/ingredients`, `POST /api/v1/ingredients`, `POST /api/v1/catalog/master_items/import`, `GET /api/v1/inventory`, `POST /api/v1/inventory/movements`, `POST /api/v1/inventory/transfers`

* **ตรวจสอบคำสั่งซื้อ, POS, แจ้งเตือนโอนเงิน, ส่งออก CSV, เดลิเวอรี และการพิมพ์:** `POST /api/v1/order-reviews`, `PATCH /api/v1/order-reviews/:review_id/items/:item_id`, `POST /api/v1/order-reviews/:review_id/confirm`, `POST /api/v1/pos/orders`, `POST /api/v1/pos/orders/:id/void`, `POST /api/v1/pos/shifts/open`, `POST /api/v1/pos/shifts/close`, `GET /api/v1/pos/shifts/:shift_id/z-report`, `POST /api/v1/pos/orders/:order_id/transfer-alert`, `GET /api/v1/payments/transfer-alerts`, `DELETE /api/v1/payments/transfer-alerts`, `GET /api/v1/orders/confirmed/export`, `GET /api/v1/delivery/platform-fees`, `PUT /api/v1/delivery/platform-fees`, `GET /api/v1/delivery/orders`, `POST /api/v1/delivery/orders`, `POST /api/v1/delivery/orders/import`, `PATCH /api/v1/delivery/orders/:id/settlement`, `GET /api/v1/print/pos-receipt/:order_id`, `GET /api/v1/print/delivery-slip/:delivery_order_id`, `GET /api/v1/print/z-report/:shift_id`, `POST /api/v1/print-jobs`

* **สมาชิก, แต้ม, แพ็กเกจ, รายงานการเงิน, Excel และ LINE LIFF:** `GET /api/v1/members/lookup`, `POST /api/v1/members`, `GET /api/v1/members/:id`, `POST /api/v1/members/:id/points/redeem`, `GET /api/v1/packages`, `POST /api/v1/members/:id/packages`, `POST /api/v1/members/:id/packages/:pkgId/redeem`, `GET /api/v1/reports/daily-performance`, `GET /api/v1/reports/financial-12m`, `GET /api/v1/analytics/bep-summary`, `POST /api/v1/excel/import`, `GET /api/v1/excel/export`, `POST /api/v1/liff/auth`, `GET /api/v1/liff/me`, `POST /api/v1/liff/coupons/redeem`, `GET /api/v1/liff/storefront`