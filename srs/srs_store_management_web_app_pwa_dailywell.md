# Software Requirements Specification (SRS) — Store Management Web App / PWA

**ระบบ:** DailyWell (รองรับบริบทร้านค้า `SHP-DAILYWELL` และ `SHP-BHOUSE` / Bestie's house)
**ส่วนประกอบ:** Store Management Web App / PWA (iPadOS & Desktop — หน้าบ้าน POS & หลังบ้าน Back-of-House)
**เวอร์ชันเอกสาร:** `v3.0` (อ้างอิง `DailyWell_SRS_v3`, โมเดลการเงิน v12–v15, สเปก Import/ฐานข้อมูล v16 และ `Design System v2.0`)
**สาขาตั้งต้น:** `BR-01` (อำเภอเมืองสุพรรณบุรี) และ `BR-02` (มหาวิทยาลัยเกษตรศาสตร์ วิทยาเขตกำแพงแสน) รองรับการดูแยกสาขาและรวมภาพรวม (`ALL` / `CONSOLIDATED`)

---

## 1. บทนำและขอบเขตของ Web App / PWA

### 1.1 วัตถุประสงค์
กำหนดข้อกำหนดสำหรับแอปพลิเคชันเว็บและ PWA บน **iPadOS** และ **Desktop** ของระบบ **DailyWell** ที่แบ่งการทำงานออกเป็นส่วนหน้าบ้าน (**Front-of-House / POS**) และส่วนหลังบ้าน (**Back-of-House**) โดยใช้ระบบการออกแบบตาม **`DailyWell — คู่มือระบบการออกแบบ (Design System v2.0)`** อย่างเคร่งครัด

### 1.2 ขอบเขตระบบ Web App / PWA
* **ส่วนหน้าบ้าน (Front-of-House / POS):** การตรวจสอบตะกร้า (`10_Customer_Order_Review`) บัญชีรับโอน QR พร้อมเพย์รายสาขา (`11_Branch_Payment_Accounts`) การแจ้งเตือนเงินโอนเข้า (Toast, Web Audio chime และตารางประวัติ) ตารางบิลยืนยันแล้ววันนี้และปุ่มส่งออก CSV (`exportConfirmedOrdersCsv()`) ออเดอร์เดลิเวอรี (`LINE MAN วงใน`, `GrabFood`) ระบบสมาชิก/แต้ม/แพ็กเกจ การปิดกะ (`Z-Report`) และการสั่งพิมพ์ผ่านเครื่องพิมพ์ความร้อน 58 มม. (`BT-58D`)
* **ส่วนหลังบ้าน (Back-of-House):** การจัดการสาขา ฤดูกาล/OPEX รายงานการเงิน 12 เดือน/BEP/จำลองเป้าหมายกำไรสุทธิ `100,000.00` บาท/เดือน การจัดการวัตถุดิบ/เมนู/สูตร BOM/% GP สต็อกรายสาขา การนำเข้า/ส่งออก/ซิงก์/สำรองข้อมูล Excel (`VAL-01` ถึง `VAL-39`) การจัดการผู้ใช้/RBAC/PIN แดชบอร์ด `SUPER_ADMIN`/แพ็กเกจ/นโยบายลบข้อมูล และหน้าตั้งค่าธีมพร้อม Live Preview

---

## 2. Design System และการตั้งค่าธีม (อ้างอิง Design System v2.0)

### 2.1 แนวทางและการรองรับชุดสี
* ใช้มาตรฐาน **`DailyWell — คู่มือระบบการออกแบบ (Design System v2.0)`** แนวคิด **Clean Modern Botanical & Soft Dimensionality** พร้อมคงชุดสี Warm Minimalism ของ BHouse (`#795b57`, `#fffaf6`, `#594541`, `#a56d76`, `#f2c8c4`, `#9c8580`) ไว้เป็น Preset ตัวเลือก
* **Primary Color Scale:** รองรับ Preset ชุดสี Primary (`Emerald Default`, `BHouse Warm`, `Ocean Mint`, `Warm Amber`) และการสร้างเฉดสี `--brand-50` ถึง `--brand-950` อัตโนมัติจากสีฐาน (`Custom Base`) โดยค่าเริ่มต้นคือ **Emerald Default** (`#E4FFEA` ถึง `#00280E`) และใช้ **`--brand-400` (`#50C878`)** เป็นสี **Primary (`--accent`)** เริ่มต้น
* **Secondary Color (`--cut-accent`):** ค่าเริ่มต้น **`#DFB7A5`** ใช้กับเส้นตัดขอบด้านซ้ายของกล่องข้อมูลย่อย เส้นคั่น `dw-cut-rule` ป้ายกำกับ `dw-cut-tag` และฐาน 3 มิติของปุ่มกดหลัก รองรับการเลือกเฉดสำรอง (`#E7C5B5`, `#D4A38C`, `#C28B72`) หรือเลือกสีเองผ่าน Color Picker พร้อมคำนวณ `--brown-shadow-soft` และ `--brown-shadow-faint`

### 2.2 โหมดสว่าง/มืด ตัวอักษร มิติชั้นเชิง และหน้าตั้งค่าธีม
* **โหมดสว่าง (`data-theme="light"`):** พื้นหลังโปร่งอ่อนสบายตา (`--bg-app: color-mix(in srgb, var(--brand-50) 12%, #FFFFFF)`, `--bg-surface: #FFFFFF`, `--bg-subtle: color-mix(in srgb, var(--brand-50) 34%, #FFFFFF)`)
* **โหมดมืด (`data-theme="dark"`):** พื้นหลังเข้มลึกคมชัด (`--bg-app: color-mix(in srgb, var(--brand-950) 45%, #020403)`, `--bg-surface: color-mix(in srgb, var(--brand-950) 78%, #040806)`, `--bg-subtle: color-mix(in srgb, var(--brand-900) 58%, #060B08)`) และคำนวณสีตัวอักษรบนปุ่ม Primary (`--on-accent`) อัตโนมัติ
* **ตัวอักษร:** ฟอนต์ `"IBM Plex Sans Thai", "Prompt", "Inter", sans-serif` รองรับขนาดตัวอักษรทั้งระบบ (`--base-font-size`) 4 ระดับ (`14px`, `16px` ค่าเริ่มต้น, `18px`, `20px`) และรองรับการปรับสี `--text-primary` และ `--text-secondary` แยกอิสระพร้อมปุ่ม **"อัตโนมัติ"**
* **มิติและรัศมีความโค้ง:** รองรับความโค้งมน (`--radius-card` / `--radius-elem`: `8px/6px`, `12px/9px`, `14px/10px` ค่าเริ่มต้น, `16px/12px`), ระยะยกตัว (`--depth-lift: 0px–8px`), ชั้นการ์ดซ้อน (`dw-stacked`), เส้นขอบสว่างด้านบน (`--rim-light`) และโหมดแสงเงา (`soft`, `gentle`, `none`)
* **หน้าตั้งค่าธีมและ Live Preview:** สำหรับผู้มีสิทธิ์ (`SUPER_ADMIN`, `OWNER`, `MANAGER` ตามสิทธิ์สาขา) รองรับการปรับค่าทั้งหมด กด **"รีเซ็ตค่าเริ่มต้น"** หรือ **"บันทึกการตั้งค่าธีม"** จัดการ/สลับ/คัดลอก Preset ข้ามสาขา และแสดงหน้าต่าง **Live Preview** แบบเรียลไทม์ (การ์ดยอดขายวันนี้เทียบเป้า `฿11,007.00`, `% GP` เป้าหมาย `49.47%`, แถบความคืบหน้า, ปุ่มแอ็กชัน และป้ายสาขา `BR-01`, `BR-02`, `ALL`)
* **คลัง Form Input:** รองรับ Text, Search (พร้อมปุ่มล้าง), Currency `฿` & Number, Touch Quantity Stepper (`−`/`+`), Password/PIN (พร้อมปุ่มแสดง/ซ่อน), Select, Date/Time, Image Path URL (ตามกฎ `VAL-34` / `VAL-35` พร้อมพรีวิวรูป), Textarea (พร้อมตัวนับตัวอักษร), Radio Cards, Checkboxes, Toggle Switches, Range Slider (`% Yield`) และสถานะ Valid / Error / Disabled

---

## 3. ความต้องการเชิงฟังก์ชัน (Functional Requirements)

### 3.1 การเข้าสู่ระบบ การสลับสาขา RBAC และมุมมองผู้ดูแลระบบ
* **FR-WEB-01 (Login & PIN Lock):** รองรับการเข้าสู่ระบบด้วย Google Sign-In, บัญชี/รหัสผ่าน และปลดล็อก/สลับกะด้วยรหัส PIN พร้อมปุ่มสลับสาขา (`BR-01`, `BR-02`, `ALL` ตามสิทธิ์)
* **FR-WEB-02 (Role-Based UI Guard):** ซ่อนเมนูและการแสดงผลข้อมูลกำไรสุทธิ ต้นทุนเชิงลึก และการตั้งค่าแพ็กเกจ/ลบข้อมูลร้านเมื่อเข้าใช้งานด้วยบทบาท `CASHIER` และแสดงแดชบอร์ด `SUPER_ADMIN` สำหรับผู้ดูแลระบบสูงสุด (สถานะการชำระเงิน วันเริ่ม/หมดอายุ จำนวนวันคงเหลือ สถานะแจ้งเตือน $\le 14$ วัน หรือหมดอายุ และสัดส่วนการใช้โควตาเทียบแพ็กเกจ)

### 3.2 หน้าบ้าน (Front-of-House / POS & Operations)
* **FR-WEB-03 (Order Review `10_Customer_Order_Review`):** แสดงรหัส/ชื่อเมนู หมวดหมู่ สาขา (`BR-01` / `BR-02`) รูปภาพสินค้า (`image_url`) ภาชนะ/รูปแบบเสิร์ฟ (`serving_unit`) และหมายเหตุพิเศษ รองรับปุ่ม action รายบรรทัด (`KEEP`, `EDIT_QTY`, `REMOVE`) คำนวณ `SUBTOTAL`, `DISCOUNT`, `PKG_PROMO` (`PK-01`, `PK-02`, `PK-03`) และ `NET_TOTAL` อัตโนมัติ (ห้ามติดลบ) เลือกวิธีชำระเงิน และสร้างใบสรุปรายการสั่งซื้อ (`Order Summary`) ที่พิมพ์หรือคัดลอกได้
* **FR-WEB-04 (Branch Payment Accounts `11_Branch_Payment_Accounts`):** แสดง QR พร้อมเพย์ หมายเลขพร้อมเพย์ ธนาคาร เลขบัญชี และชื่อบัญชีตามสาขาที่เลือก พร้อมปุ่มคัดลอกและแนบข้อมูลบัญชีลงใน `Order Summary`
* **FR-WEB-05 (Transfer Alert Notifications):** รองรับสถานะ `PENDING_TRANSFER` / `TRANSFER_RECEIVED` / `NOT_APPLICABLE`, `transfer_ref_no`, `transfer_received_at`, กล่องแจ้งเตือนมุมขวาบน (`Toast`), เสียงแจ้งเตือนแบบ 2 โทน (`playTransferChimeSound` ผ่าน Web Audio API พร้อมปุ่มเปิด/ปิดเสียง) และตารางประวัติการแจ้งเตือนเงินโอนเข้า (`transferHistoryTable` เรียงล่าสุดบนสุด พร้อมตัวนับจำนวนรายการและปุ่มล้างประวัติ)
* **FR-WEB-06 (Confirmed Orders & CSV Export):** แสดงตารางบิลยืนยันแล้ววันนี้ตามสาขา พร้อมปุ่มล้างบิลวันนี้ที่อัปเดตยอดสรุปและแถบความคืบหน้ารายเดือนทันที และรองรับฟังก์ชันส่งออก `.csv` (`exportConfirmedOrdersCsv()`) แบบ **UTF-8 พร้อม BOM (`\uFEFF`)** ชื่อ `confirmed_orders_<สาขา>_<YYYYMMDD>.csv` คอลัมน์ `time, order_code, branch_code, customer_name, payment_method, net_total_thb` พร้อม Escape เครื่องหมายจุลภาคและอัญประกาศคู่
* **FR-WEB-07 (Delivery, Loyalty/Packages & Shift Z-Report):** บันทึกและกระทบยอดออเดอร์ `LINE MAN วงใน` และ `GrabFood` (แสดง GP + 7% VAT) ค้นหาสมาชิกด้วยเบอร์โทร/รหัสสมาชิก สะสม/ใช้แต้ม ขาย/ตัดสิทธิ์แพ็กเกจข้ามสาขา และปิดกะสิ้นวัน (`Z-Report`) เทียบเป้าขายและ BEP ตามฤดูกาล (`เปิดเทอม` / `ซัมเมอร์` / `ปิดเทอม`)

### 3.3 หลังบ้าน (Back-of-House, Costing, Excel & Printing)
* **FR-WEB-08 (Catalog, BOM & Financial Analytics):** จัดการวัตถุดิบ/บรรจุภัณฑ์ เมนูขายปลีก สูตร BOM และ `% waste` แสดงต้นทุนต่อหน่วยและ `% GP` เทียบเกณฑ์ `49.47%` พร้อมแดชบอร์ดการเงิน 12 เดือน (`216` วันเปิดขาย) จุดคุ้มทุน (`BEP`) เงินสำรองปิดเทอม 2 เดือน และตัวจำลอง 4 แนวทางสู่เป้ากำไรสุทธิ `100,000.00` บาท/เดือน ในช่วงเปิดเทอม
* **FR-WEB-09 (Excel Import/Export & Validation UI):** รองรับการนำเข้า/ส่งออก/ซิงก์/สำรองข้อมูลไฟล์ Excel (เช่น `BHouse_DailyWell_Web_Import_Template_v16.xlsx`) แสดงรายงานผลการตรวจสอบกฎ `VAL-01` ถึง `VAL-39` แบบแยกชัดเจนระหว่าง **`BLOCK`** และ **`WARNING`** พร้อมแจ้งเตือนโควตาแพ็กเกจและนโยบายการลบข้อมูลล่วงหน้า (30, 14, 7 และ 1 วัน)
* **FR-WEB-10 (Thermal Printer `BT-58D` & Barcode):** รองรับการพิมพ์ใบเสร็จ POS ใบปะหน้าเดลิเวอรี (ห้ามแสดง `GP%` และต้นทุนหลังบ้าน) และรายงานปิดกะผ่านเครื่องพิมพ์ความร้อน 58 มม. (`EasyPrint Portable 58mm Bluetooth รุ่น BT-58D` พื้นที่พิมพ์ ~48 มม. ESC/POS & Monochrome Bitmap รองรับภาษาไทยและ `฿`) แสดงสถานะการเชื่อมต่อ/คิวพิมพ์ แจ้งเตือนเมื่อหลุดการเชื่อมต่อ และ fallback สู่เบราว์เซอร์/iPadOS พร้อมรองรับการสแกนบาร์โค้ด

---

## 4. ความต้องการเชิงคุณภาพ (Non-Functional Requirements)

* **NFR-WEB-01 (Touch & Responsive Ergonomics):** ออกแบบปุ่มสัมผัส ระยะห่าง และขนาดตัวอักษรให้เหมาะกับการใช้งานบน iPadOS และ Desktop ในร้านค้าที่มีจังหวะการทำงานรวดเร็ว
* **NFR-WEB-02 (Visual & Contrast Compliance):** ทุกการตั้งค่าธีม โหมดสว่าง/มืด ขนาดตัวอักษร (`14px–20px`) และสีตัวอักษรต้องอัปเดตทันทีผ่าน CSS Custom Properties โดยรักษาความชัดเจนและอ่านง่ายในทุกโหมด

---

## 5. โครงสร้างโมดูลและหน้าจอหลักของ Web App / PWA

* **หน้าบ้าน (POS & Storefront Operations):** หน้าตรวจสอบตะกร้า (`10_Customer_Order_Review`), หน้าบัญชีรับโอนรายสาขา (`11_Branch_Payment_Accounts`), แผงควบคุมการรับชำระเงิน & กล่องแจ้งเตือนโอนเข้า + ตารางประวัติ (`transferHistoryTable`), ตารางบิลยืนยันแล้ววันนี้ & ปุ่มส่งออก CSV (`exportConfirmedOrdersCsv()`), หน้าออเดอร์เดลิเวอรี (`LINE MAN วงใน`, `GrabFood`), หน้าสมาชิก/แต้ม/แพ็กเกจ, หน้าปิดกะ (`Z-Report`) และแผงสถานะเครื่องพิมพ์ `BT-58D` / สแกนบาร์โค้ด
* **หลังบ้าน (Management, Costing, Excel & Theme):** หน้าจัดการสาขา/ฤดูกาล/OPEX, หน้าการเงิน 12 เดือน/BEP/จำลองเป้ากำไรสุทธิ `100,000.00` บาท/เดือน, หน้าแคตตาล็อก/สูตร BOM/% GP/สต็อก, หน้าอัปโหลด/ซิงก์/สำรองข้อมูล Excel (`VAL-01`–`VAL-39`), หน้าจัดการผู้ใช้/RBAC/PIN, แดชบอร์ด `SUPER_ADMIN`/แพ็กเกจ/สถานะการลบข้อมูล และหน้าตั้งค่าธีมพร้อม **Live Preview**