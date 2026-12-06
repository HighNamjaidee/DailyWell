# Software Requirements Specification (SRS) — Backend REST API

**ระบบ:** DailyWell (รองรับบริบทร้านค้า `SHP-DAILYWELL` และ `SHP-BHOUSE` / Bestie's house)
**ส่วนประกอบ:** Backend REST API (`/api/v1`)
**เวอร์ชันเอกสาร:** `v3.1` (อัปเดตเพิ่ม Database Configuration และอ้างอิง `DailyWell_SRS_v3`, โมเดลการเงิน v12–v15, สเปก Import/ฐานข้อมูล v16 และ `Design System v2.0`)
**สาขาตั้งต้น:** `BR-01` (อำเภอเมืองสุพรรณบุรี) และ `BR-02` (มหาวิทยาลัยเกษตรศาสตร์ วิทยาเขตกำแพงแสน) รองรับการดูแยกสาขาและรวมภาพรวม (`ALL` / `CONSOLIDATED`)

---

## 1. บทนำและขอบเขตของ Backend REST API

### 1.1 วัตถุประสงค์
กำหนดข้อกำหนดเชิงฟังก์ชัน ข้อกำหนดเชิงคุณภาพ การตั้งค่าการเชื่อมต่อฐานข้อมูล โครงสร้างฐานข้อมูล และรายการ API Endpoints สำหรับส่วน **Backend REST API (`/api/v1`)** ที่ทำหน้าที่เป็นศูนย์กลางข้อมูล ตรรกะทางธุรกิจ การยืนยันตัวตน การควบคุมสิทธิ์ การคำนวณต้นทุน/GP%/BEP การตัดสต็อก/BOM การซิงก์ไฟล์ Excel และการทำงานร่วมกับ **Store Management Web App / PWA** และ **Customer Portal (LINE OA & LINE LIFF)**

### 1.2 ขอบเขตระบบ API
* จัดการ Multi-Tenant, การยืนยันตัวตน (Google Sign-In / OAuth 2.0 / OIDC, Email/Password, PIN), RBAC, แดชบอร์ด `SUPER_ADMIN`, โควตาแพ็กเกจ และนโยบายการลบข้อมูลอัตโนมัติ
* จัดการการนำเข้า/ส่งออก/ซิงก์/สำรองไฟล์ Excel ประจำบริษัท (`BHouse_DailyWell_Web_Import_Template_v16.xlsx`) พร้อมกฎตรวจสอบ `VAL-01` ถึง `VAL-39`
* คำนวณต้นทุนวัตถุดิบ/บรรจุภัณฑ์ กำไรขั้นต้น (`GP%`) จุดคุ้มทุน (`BEP`) และจำลองสถานการณ์ทางการเงินตามรอบปีการศึกษา 12 เดือน (`216` วันเปิดขาย)
* จัดการแคตตาล็อก สูตร BOM สต็อกรายสาขา ตะกร้า/ออเดอร์ POS เดลิเวอรี (`LINE MAN วงใน`, `GrabFood`) การแจ้งเตือนเงินโอนเข้า การส่งออก CSV การปิดกะ (`Z-Report`) สมาชิก/แต้ม/แพ็กเกจ คิวการพิมพ์ (`BT-58D`) และธีม/พรีวิว

---

## 2. เกณฑ์การดำเนินงานและการเงินตั้งต้น (Baseline Parameters)

* **แบรนด์และรหัสร้านค้า:** Bestie's house คาเฟ่ไอติมโฮมเมด / BHouse (`SHP-BHOUSE`) และ Daily Well (`SHP-DAILYWELL`)
* **สาขาตั้งต้น:**
  * `BR-01`: 86 ม.4 สนามชัย อ.เมือง จ.สุพรรณบุรี 72000 | โทร. 082 921 9912 | เปิดทุกวัน 10:00 AM – 6:30 PM
  * `BR-02`: มหาวิทยาลัยเกษตรศาสตร์ วิทยาเขตกำแพงแสน | เปิดทุกวัน 10:00 AM – 6:30 PM (ปรับแต่งตามสาขาได้)
* **แคตตาล็อกและเกณฑ์ต้นทุน:**
  * รองรับ 89 รายการวัตถุดิบ/บรรจุภัณฑ์ และ 73 เมนูขายปลีก (ขยายเป็น 79 SKUs, สูตร BOM 307 บรรทัด และ 52 รายการในเทมเพลต Import v16)
  * ราคาขายเฉลี่ยเป้าหมาย (Average Ticket): `65.00` บาท | น้ำสลัด/น้ำจิ้ม: `@ 59.00` บาท
  * Target `GP%` มาตรฐาน: `49.47%` (`Variable Cost %`: `50.53%`) | สัดส่วนภาชนะตั้งต้น: กล่อง `60%` `@ 75.00` บาท และ แก้ว/ขวด `40%` `@ 50.00` บาท
  * ตัวอย่างแพ็กเกจและสูตร BOM อัปเดต: `PK-03` (โปรโมชั่นผูกปิ่นโต เหมาจ่ายรายเดือน จ.–ศ. 20 วัน/เดือน ราคาขาย `1,390.00` บาท ต้นทุนวัตถุดิบ `944.52` บาท ต้นทุนบรรจุภัณฑ์ `77.00` บาท รวมต้นทุน `1,021.52` บาท กำไรขั้นต้น `368.48` บาท หรือ `26.51%`) และ `DR-25` (เพิ่มพริกป่นคั่ว `6` กรัม ราคาขาย `59.00` บาท รวมต้นทุน `31.23` บาท กำไรขั้นต้น `27.77` บาท หรือ `47.06%`)
* **CAPEX และค่าเสื่อมราคา:** CAPEX มาตรฐาน `102,000.00` บาท | CAPEX กรอบประหยัด `37,000.00` บาท | ค่าเสื่อมราคา `1,033.33` บาท/เดือน (`12,400.00` บาท/ปี)
* **ปฏิทินรอบปีการศึกษา 12 เดือน (`216` วันเปิดขาย/ปี):**
  * **เปิดเทอมปกติ (8 เดือน: ก.ค.–ต.ค., ธ.ค.–มี.ค.):** `22` วัน/เดือน | เป้าขาย `11,007.00` บาท/วัน (`242,154.00` บาท/เดือน) | Cash OPEX `53,000.00` บาท/เดือน (ค่าเช่า/น้ำไฟ `20,000.00` + ค่าแรง `33,000.00`) | Total OPEX `54,033.33` บาท/เดือน | BEP `109,213.65` บาท/เดือน (`4,964.26` บาท/วัน รวมค่าเสื่อม; `4,869.32` บาท/วัน Cash BEP)
  * **ซัมเมอร์ (2 เดือน: เม.ย.–พ.ค.):** `20` วัน/เดือน | เป้าขาย `3,522.24` บาท/วัน (`70,444.80` บาท/เดือน) | Cash OPEX `33,000.00` บาท/เดือน (ค่าเช่า/น้ำไฟ `18,000.00` + ค่าแรง `15,000.00`) | Total OPEX `34,033.33` บาท/เดือน | BEP `68,789.10` บาท/เดือน (`3,439.46` บาท/วัน รวมค่าเสื่อม; `3,335.03` บาท/วัน Cash BEP)
  * **ปิดเทอมหยุดขาย (2 เดือน: พ.ย., มิ.ย.):** `0` วัน/เดือน | ยอดขาย `0.00` บาท | Cash OPEX `16,000.00` บาท/เดือน | Total OPEX `17,033.33` บาท/เดือน
* **ภาพรวมรายปีและเงินสำรอง:** รายได้รวมทั้งปี `2,078,121.60` บาท (เฉลี่ย `173,176.80` บาท/เดือน) | EBITDA `506,148.28` บาท | EBIT `493,748.32` บาท | กระแสเงินสดสะสมปลายปี `404,148.28` บาท (คืนทุนในเดือนที่ 2) พร้อมรองรับการจำลองสถานการณ์สู่เป้ากำไรสุทธิ `100,000.00` บาท/เดือน ในช่วงเปิดเทอม และการกันเงินสำรองปิดเทอม 2 เดือนล่วงหน้า

---

## 3. การตั้งค่าการเชื่อมต่อฐานข้อมูล (Database Configuration)

### 3.1 พารามิเตอร์การเชื่อมต่อ PostgreSQL
ระบบ Backend REST API เชื่อมต่อกับฐานข้อมูล PostgreSQL บน Aiven Cloud ตามรายละเอียดดังนี้:

| รายการตั้งค่า (Parameter) | ค่ากำหนด (Value) | คำอธิบาย / หมายเหตุ |
| :--- | :--- | :--- |
| **Database Engine** | PostgreSQL | ฐานข้อมูลเชิงสัมพันธ์หลักของระบบ |
| **Service URI** | `postgres://CLICK_TO:REVEAL_PASSWORD@daily-well-db-daily-well.f.aivencloud.com:18522/defaultdb?sslmode=require` | ใช้ค่า Placeholder แทนรหัสผ่านจริงในเอกสารและโค้ด |
| **Database name** | `defaultdb` | ชื่อฐานข้อมูลหลัก |
| **Host** | `daily-well-db-daily-well.f.aivencloud.com` | โฮสต์ฐานข้อมูลบน Aiven Cloud |
| **Port** | `18522` | พอร์ตเชื่อมต่อฐานข้อมูล |
| **User** | `avnadmin` | ชื่อผู้ใช้งานฐานข้อมูลหลัก |
| **Password** | `<REDACTED / ENV_SECRET>` | จัดเก็บผ่าน Environment Variable / Secret Manager ห้ามฮาร์ดโค้ด |
| **SSL mode** | `require` | บังคับการเชื่อมต่อแบบเข้ารหัส SSL/TLS |
| **CA certificate** | `<PROVIDED_VIA_ENV_OR_FILE>` | ใบรับรอง CA สำหรับตรวจสอบการเชื่อมต่อ SSL (ดึงจากระบบ/ไฟล์แยกต่างหาก) |
| **Connection limit** | `15` | ขีดจำกัดการเชื่อมต่อสูงสุดของฐานข้อมูล (`max_connections` / pool cap) |

### 3.2 ตัวอย่าง Environment Variables และ Connection Pooling
* ตัวแปรสภาพแวดล้อมที่แนะนำสำหรับ Backend API:
  * `DATABASE_URL="postgres://avnadmin:<DB_PASSWORD>@daily-well-db-daily-well.f.aivencloud.com:18522/defaultdb?sslmode=require"`
  * `DB_HOST="daily-well-db-daily-well.f.aivencloud.com"`
  * `DB_PORT="18522"`
  * `DB_NAME="defaultdb"`
  * `DB_USER="avnadmin"`
  * `DB_SSL_MODE="require"`
  * `DB_CA_CERT_PATH="<PATH_TO_CA_CERT>"` (หรือ `DB_CA_CERT_BASE64`)
  * `DB_CONNECTION_LIMIT="15"`
* **การจัดการ Connection Pool:** เนื่องจากฐานข้อมูลกำหนด `Connection limit` ไว้ที่ `15` การตั้งค่า Pool ของแอปพลิเคชัน (เช่น `max` pool size ต่อ instance) ต้องคำนวณเผื่อไว้ไม่ให้เกินขีดจำกัดรวมของฐานข้อมูล พร้อมกำหนด `idleTimeoutMillis` และ `connectionTimeoutMillis` เพื่อป้องกันการแย่งหรือค้างของการเชื่อมต่อ

---

## 4. ความต้องการเชิงฟังก์ชัน (Functional Requirements)

### 4.1 Multi-Tenant, การยืนยันตัวตน, RBAC, Super Admin, แพ็กเกจ และนโยบายลบข้อมูล
* **FR-API-01 (Multi-Tenant & Soft Delete):** รองรับการสร้างร้านค้าใหม่ (`shop_code` / `shop_slug`) แยกข้อมูลทุกระดับระหว่างร้านค้า จัดการสถานะร้าน (`ACTIVE`, `TRIAL`, `SUSPENDED`) และบังคับใช้ **Soft Delete** (`is_deleted`, `deleted_at`, `deleted_by`) เป็นค่าเริ่มต้น พร้อมบันทึก `audit_logs` ทุกครั้ง การลบถาวร (Hard Delete) อนุญาตเฉพาะ `SUPER_ADMIN`
* **FR-API-02 (Authentication & PIN):** รองรับ Google Sign-In / OAuth 2.0 / OIDC (`google_sub`, `google_email`), บัญชี/รหัสผ่าน และ PIN สำหรับล็อกหน้าจอ/สลับกะ อัปเดต `last_login_at` รองรับการระงับบัญชีและการบังคับออกจากระบบ (`force logout`)
* **FR-API-03 (RBAC & Data Masking):** บังคับสิทธิ์ตามบทบาท `SUPER_ADMIN`, `OWNER`, `MANAGER`, `CASHIER`, `KITCHEN_PREP` ระบบ API ต้องกรองและซ่อนข้อมูลกำไรสุทธิ ต้นทุนเชิงลึก และการตั้งค่าแพ็กเกจ/ลบข้อมูลร้านเมื่อผู้เรียกใช้งานมีบทบาท `CASHIER`
* **FR-API-04 (Super Admin Dashboard API):** ให้บริการข้อมูลภาพรวมทุกร้านค้าสำหรับ `SUPER_ADMIN` ได้แก่ สถานะการชำระเงิน วันเริ่มใช้งาน วันหมดอายุ จำนวนวันที่เหลือ สถานะแจ้งเตือนวันหมดอายุ (หมดอายุแล้ว หรือใกล้หมดอายุภายใน $\le 14$ วัน) และสัดส่วนการใช้งานจริงเทียบโควตา (สาขา พนักงาน บิลรายเดือน เมนู SKU และบรรทัดสูตร BOM)
* **FR-API-05 (Plans & Special Grants):** รองรับแพ็กเกจ `PLN-FREE`, `PLN-BASIC`, `PLN-STANDARD`, `PLN-PREMIUM` และแพลนพิเศษ `PLN-BHOUSE-ALL` / `PLN-BHOUSE-VIP` (`0.00` บาท/เดือน, `ADMIN_GRANTED_FREE`, `EXEMPT_ADMIN_PLAN`) ที่กำหนดได้เฉพาะจากหลังบ้าน/ผู้ดูแลระบบพร้อมบันทึก `Audit Log`
* **FR-API-06 (Inactivity Purge Policy & Warnings):** ติดตาม `last_login_at` แยกตาม `shop_code` สำหรับนโยบายลบข้อมูลเมื่อไม่ล็อกอินเกิน 3 เดือน ส่งแจ้งเตือนล่วงหน้า **30, 14, 7 และ 1 วัน (24 ชั่วโมง)** ทางอีเมล Google ของ Owner และในระบบ โดยยกเว้นการลบข้อมูลอัตโนมัติสำหรับแพลนที่ชำระเงินแล้วและสถานะการชำระเงินยังมีผล รวมถึงแพลนพิเศษที่ได้รับข้อยกเว้น

### 4.2 การนำเข้า/ส่งออก/ซิงก์/สำรองข้อมูล Excel (`VAL-01` ถึง `VAL-39`)
* **FR-API-07 (Excel Backup & Sync):** รองรับการนำเข้า/ส่งออก/ซิงก์/สำรองไฟล์ Excel ประจำบริษัท (เช่น `BHouse_DailyWell_Web_Import_Template_v16.xlsx`) โดยระบบต้องสร้างไฟล์สำรองก่อนเขียนทับทุกครั้งและบันทึก `Audit Log`
* **FR-API-08 (Validation Rules `VAL-01` – `VAL-39`):** ตรวจสอบข้อมูลก่อนนำเข้าตามกฎ `VAL-01` ถึง `VAL-39` แยกผลลัพธ์เป็น 2 ระดับ:
  * **`BLOCK`:** ปฏิเสธการนำเข้าแถวหรือทั้งไฟล์เมื่อผิดเกณฑ์ เช่น รหัสซ้ำ อ้างอิงรหัสไม่ตรง โควตาแพ็กเกจเกิน ค่าติดลบ `% Yield` นอกช่วง `1%–100%` หรือระบุรูปภาพที่ไม่ใช่ Path URL (`VAL-34` / `VAL-35`)
  * **`WARNING`:** แจ้งเตือนล่วงหน้าให้ผู้ใช้รับทราบ เช่น `% GP` ต่ำกว่าเกณฑ์ `49.47%` จำนวนบิลใกล้เต็มโควตา หรือวันหมดอายุใกล้เข้ามา

### 4.3 เมนู สูตร BOM ต้นทุน/% GP และสต็อกรายสาขา
* **FR-API-09 (Costing, BOM & GP% Engine):** คำนวณต้นทุนวัตถุดิบ ต้นทุนบรรจุภัณฑ์ `% waste` ต้นทุนต่อหน่วย กำไรขั้นต้น และ `% GP` เทียบเกณฑ์ `49.47%` พร้อมคำนวณราคาแนะนำสำหรับ POS และเดลิเวอรี รองรับการจำลองสถานการณ์ (Scenario Analysis) และการคำนวณ BEP รายเดือน/รายวัน
* **FR-API-10 (Branch Inventory & Stock Deduction):** จัดการยอดคงเหลือสต็อกแยกตามสาขา (`BR-01`, `BR-02`) รองรับการโอนย้ายสต็อกข้ามสาขา และตัดสต็อกวัตถุดิบตามสูตร BOM แบบอะตอมมิก (Atomic) เมื่อยืนยันการขาย POS ยืนยันออเดอร์เดลิเวอรี หรือตัดสิทธิ์แพ็กเกจ

### 4.4 Order Review, Transfer Alert, CSV Export, Delivery, Z-Report, Print & LIFF
* **FR-API-11 (Order Review & Calculation):** จัดการรายการตรวจสอบตะกร้า (`10_Customer_Order_Review`) รองรับ action `KEEP`, `EDIT_QTY`, `REMOVE` คำนวณ `SUBTOTAL`, `DISCOUNT`, `PKG_PROMO` (`PK-01`, `PK-02`, `PK-03`) และ `NET_TOTAL` (ป้องกันค่าติดลบ) พร้อมเชื่อมข้อมูลบัญชีรับโอนรายสาขา (`11_Branch_Payment_Accounts`)
* **FR-API-12 (Transfer Alerts & Confirmed Orders CSV):** บันทึกและดึงข้อมูลสถานะการโอนเงิน (`PENDING_TRANSFER`, `TRANSFER_RECEIVED`, `NOT_APPLICABLE`), `transfer_ref_no`, `transfer_received_at` และประวัติการแจ้งเตือนเงินโอนเข้า รองรับการล้างประวัติ และให้บริการส่งออกบิลยืนยันแล้ววันนี้เป็นไฟล์ `.csv` รูปแบบ **UTF-8 พร้อม BOM (`\uFEFF`)** คอลัมน์ `time, order_code, branch_code, customer_name, payment_method, net_total_thb`
* **FR-API-13 (Delivery, Members, Packages & Z-Report):** คำนวณค่าธรรมเนียมแพลตฟอร์มเดลิเวอรี (`LINE MAN วงใน`, `GrabFood` รวม GP + 7% VAT) กระทบยอด จัดการสมาชิก/แต้ม/แพ็กเกจข้ามสาขา และสรุปปิดกะ (`Z-Report`) เทียบเป้าขายและ BEP ตามฤดูกาล
* **FR-API-14 (Print Queue, Themes & LIFF Endpoints):** จัดเตรียม Payload สำหรับเครื่องพิมพ์ความร้อน 58 มม. (`BT-58D`) โดยไม่เปิดเผย `GP%` และต้นทุนหลังบ้านบนใบปะหน้าเดลิเวอรี จัดเก็บและให้บริการธีม/Preset ตามสาขา (`Design System v2.0`) และให้บริการ API สำหรับ LINE LIFF (`/liff/*`) ทั้งการยืนยันตัวตน บัตรสมาชิกดิจิทัล การแลกคูปอง/รางวัล (แยกต้นทุนโปรโมชัน) และหน้าร้าน/ตะกร้าลูกค้า

---

## 5. ความต้องการเชิงคุณภาพ (Non-Functional Requirements)

* **NFR-API-01 (Data Integrity & Atomicity):** การตัดสต็อก BOM การบันทึกออเดอร์ และการนำเข้า Excel ต้องทำงานแบบ Transaction / Atomic และสำรองข้อมูลก่อนเขียนทับทุกครั้ง
* **NFR-API-02 (Security & Access Control):** บังคับใช้ HTTPS/TLS และ SSL (`sslmode=require`) สำหรับการเชื่อมต่อฐานข้อมูล จัดเก็บข้อมูลลับผ่าน Environment Variables / Secret Manager ใช้ JWT/Session ที่ปลอดภัย ตรวจสอบ RBAC ทุก Endpoint และป้องกันการรั่วไหลของข้อมูลต้นทุน/กำไรไปยังบทบาท `CASHIER` หรือฝั่งลูกค้า LIFF
* **NFR-API-03 (Observability & Auditability):** บันทึก `audit_logs` สำหรับการสร้าง แก้ไข ลบ สลับแพ็กเกจพิเศษ นำเข้า/ส่งออก Excel และเปลี่ยนธีม พร้อมแนบ `shop_code` และ `branch_id` ทุกครั้ง และควบคุมการใช้งานการเชื่อมต่อฐานข้อมูลให้อยู่ภายใต้ `Connection limit` ที่กำหนด

---

## 6. โครงสร้างฐานข้อมูลหลักและ REST API (`/api/v1`)

### 6.1 ตารางฐานข้อมูลหลัก
ทุกตารางหลักต้องรองรับ `is_deleted` (boolean, default `false`), `deleted_at` (timestamp, nullable), `deleted_by` (string/UUID, nullable), `created_at` และ `updated_at`:
* **Tenant, แพ็กเกจ, สาขา และการเงิน:** `tenants_shops` / `tenants`, `plan_quotas` / `subscription_plans`, `branches`, `branch_payment_accounts`, `branch_seasonality_monthly` / `branch_opex_schedules`, `monthly_financial_actuals_and_cashflow`
* **ผู้ใช้, สิทธิ์, ตรวจสอบ และธีม:** `shop_users_rbac` / `users`, `user_branch_roles`, `audit_logs`, `theme_presets` / `theme_template_presets`
* **แคตตาล็อก BOM และสต็อก:** `ingredients_catalog` / `master_items_89`, `menu_items` / `retail_menus_73`, `recipe_bom`, `branch_inventory`, `stock_movements`
* **คำสั่งซื้อ POS การโอนเงิน เดลิเวอรี และกะ:** `customer_order_reviews`, `customer_order_review_items`, `pos_shifts`, `pos_orders`, `pos_order_items`, `transfer_alert_logs`, `platform_fee_configs`, `delivery_orders`, `delivery_order_items`, `shift_z_reports`
* **สมาชิก แต้ม และแพ็กเกจ:** `members`, `point_rules`, `point_ledger` / `member_point_ledger`, `packages_master`, `member_packages`, `package_usage_logs`
* **การพิมพ์และ Excel Import/Sync:** `printer_configs`, `print_jobs`, `import_validation_rules`, `excel_sync_jobs`

### 6.2 รายการ REST API Endpoints (`/api/v1`)
* **Tenant, Super Admin, Auth, RBAC, แพ็กเกจ, นโยบายลบข้อมูล และธีม:**
  * `POST /api/v1/tenants`, `GET /api/v1/tenants/current`, `PATCH /api/v1/tenants/current`
  * `GET /api/v1/super-admin/tenants/overview`
  * `POST /api/v1/auth/google`, `POST /api/v1/auth/login`, `POST /api/v1/auth/switch-branch`
  * `GET /api/v1/tenants/current/plan-and-quota`, `POST /api/v1/tenants/current/plan/upgrade`
  * `GET /api/v1/tenants/current/purge-status`, `POST /api/v1/tenants/current/purge-warnings/dispatch`
  * `GET /api/v1/users`, `POST /api/v1/users`, `PATCH /api/v1/users/:id`, `GET /api/v1/audit-logs`
  * `GET /api/v1/themes/active`, `PUT /api/v1/themes/active`, `GET /api/v1/themes/presets`, `POST /api/v1/themes/presets`, `POST /api/v1/themes/reset-default`
* **สาขา, บัญชีโอนเงิน, ฤดูกาล, แคตตาล็อก, BOM และสต็อก:**
  * `GET /api/v1/branches`, `POST /api/v1/branches`, `PATCH /api/v1/branches/:branch_id`
  * `GET /api/v1/branches/:branch_id/payment-accounts`, `PUT /api/v1/branches/:branch_id/payment-accounts`
  * `GET /api/v1/seasonality`, `PUT /api/v1/seasonality/bulk`
  * `GET /api/v1/menu-items`, `POST /api/v1/menu-items`, `PATCH /api/v1/menu-items/:id`, `GET /api/v1/menu-items/:id/bom`, `PUT /api/v1/menu-items/:id/bom`
  * `GET /api/v1/ingredients`, `POST /api/v1/ingredients`, `POST /api/v1/catalog/master_items/import`
  * `GET /api/v1/inventory`, `POST /api/v1/inventory/movements`, `POST /api/v1/inventory/transfers`
* **ตรวจสอบคำสั่งซื้อ, POS, แจ้งเตือนโอนเงิน, ส่งออก CSV, เดลิเวอรี และการพิมพ์:**
  * `POST /api/v1/order-reviews`, `PATCH /api/v1/order-reviews/:review_id/items/:item_id`, `POST /api/v1/order-reviews/:review_id/confirm`
  * `POST /api/v1/pos/orders`, `POST /api/v1/pos/orders/:id/void`, `POST /api/v1/pos/shifts/open`, `POST /api/v1/pos/shifts/close`, `GET /api/v1/pos/shifts/:shift_id/z-report`
  * `POST /api/v1/pos/orders/:order_id/transfer-alert`, `GET /api/v1/payments/transfer-alerts`, `DELETE /api/v1/payments/transfer-alerts`
  * `GET /api/v1/orders/confirmed/export`
  * `GET /api/v1/delivery/platform-fees`, `PUT /api/v1/delivery/platform-fees`, `GET /api/v1/delivery/orders`, `POST /api/v1/delivery/orders`, `POST /api/v1/delivery/orders/import`, `PATCH /api/v1/delivery/orders/:id/settlement`
  * `GET /api/v1/print/pos-receipt/:order_id`, `GET /api/v1/print/delivery-slip/:delivery_order_id`, `GET /api/v1/print/z-report/:shift_id`, `POST /api/v1/print-jobs`
* **สมาชิก, แต้ม, แพ็กเกจ, รายงานการเงิน, Excel และ LINE LIFF:**
  * `GET /api/v1/members/lookup`, `POST /api/v1/members`, `GET /api/v1/members/:id`, `POST /api/v1/members/:id/points/redeem`
  * `GET /api/v1/packages`, `POST /api/v1/members/:id/packages`, `POST /api/v1/members/:id/packages/:pkgId/redeem`
  * `GET /api/v1/reports/daily-performance`, `GET /api/v1/reports/financial-12m`, `GET /api/v1/analytics/bep-summary`
  * `POST /api/v1/excel/import`, `GET /api/v1/excel/export`
  * `POST /api/v1/liff/auth`, `GET /api/v1/liff/me`, `POST /api/v1/liff/coupons/redeem`, `GET /api/v1/liff/storefront`