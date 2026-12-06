# DailyWell Project Implementation Plan

เอกสารนี้กำหนดแผนพัฒนาระบบ DailyWell ตาม SRS เวอร์ชันปัจจุบัน โดย Backend, Store PWA และ LINE LIFF อยู่ร่วมกันใน monorepo ภายใต้ `apps/`

## แผนงานปัจจุบัน

อัปเดต: 2026-12-06

รายการในส่วนนี้ใช้เป็นลำดับงานถัดไป ส่วนสถานะและแผนลงวันที่ก่อนหน้านี้ด้านล่างเป็นบันทึกย้อนหลัง ไม่ใช่หลักฐานว่างานพร้อมใช้งานจริงครบทุกส่วน

### 1. สินค้า สูตร BOM และสต็อก

- [ ] เพิ่มหน้าจัดการสินค้า/เมนูและสูตร BOM โดยเชื่อมรายการวัตถุดิบและบรรจุภัณฑ์ที่มีอยู่ พร้อมหน่วย ปริมาณ และ `% waste`
- [ ] เพิ่มหน้ารับเข้า ปรับปรุง และดูสต็อกรายสาขา รวมถึงการโอนย้ายตามสิทธิ์
- [ ] แสดงต้นทุนต่อหน่วยและ GP พร้อมระบุเมื่อข้อมูลสูตรหรือต้นทุนไม่ครบ
- [ ] ทดสอบตั้งแต่สร้างสินค้า กำหนดสูตร รับสต็อก ขาย ตัดสต็อกและตรวจยอด รวมถึงสต็อกไม่พอ โปรโมชั่น และการแยกร้าน/สาขา

### 2. งานขายและ session

- [ ] ถ้าสาขาเป็น all ต้องเลือกสาขาก่อนเข้าหน้า order, kitchen หรือหน้าที่ต้องทำงานที่ละสาขา
- [ ] ทำ flow ตรวจสอบและยืนยันเงินโอนให้เชื่อมสถานะบิลและประวัติ โดยป้องกันการยืนยันซ้ำและตรวจสิทธิ์ตามสาขา
- [ ] ทบทวนหน้าบิลยืนยัน ปิดกะ และสิทธิ์คิวครัวให้สอดคล้องกับการทำงานจริงและ RBAC
- [ ] ออกแบบและทดสอบการออกจากระบบข้ามแท็บ รวมถึง session หมดอายุ การต่ออายุ และการสลับบัญชีโดยไม่กระทบบัญชีอื่น
- [ ] ทดสอบ POS ตั้งแต่ตะกร้า โปรโมชั่น การชำระเงิน การยืนยันบิล และข้อมูลบน dashboard แบบ end-to-end

### 3. หน้าหลังบ้านที่ยังต้องต่อยอด

- [ ] ทำรายงานการเงิน 12 เดือนและ BEP ให้แสดงรายละเอียดและตัวกรองตามสิทธิ์; ภาพรวมปัจจุบันเป็นประมาณการก่อนภาษีจาก POS และต้นทุนปัจจุบัน ไม่ใช่กำไรสุทธิจริงทุกช่องทาง
- [ ] เพิ่ม workflow บันทึกและกระทบยอด Delivery ตามสิทธิ์
- [ ] ปรับ Excel import/export ให้แสดงผลตรวจสอบ BLOCK/WARNING และสถานะงานที่อ่านได้ชัดเจน
- [ ] ทบทวนหน้าบัญชีผู้ใช้ สาขา โปรโมชั่น และข้อมูลตั้งต้นเทียบกับ SRS ก่อนใช้งานจริง

### 4. ทดสอบระบบภายนอกและอุปกรณ์

- [ ] ทดสอบ LINE LIFF ด้วย token และ channel ของแต่ละ environment รวมทั้งการสมัคร เชื่อมสมาชิก และแลกสิทธิ์
- [ ] ทดสอบเครื่องพิมพ์ BT-58D จริง ทั้งภาษาไทย สัญลักษณ์ `฿` การเชื่อมต่อหลุด และ fallback บนอุปกรณ์เป้าหมาย
- [ ] ทดสอบการสแกนบาร์โค้ด/QR และข้อจำกัดของ browser และ iPadOS บนอุปกรณ์จริง
- [ ] แทน URL รูปตัวอย่างที่เข้าถึงไม่ได้ด้วย URL รูปที่ใช้งานได้จริง

### 5. เตรียมใช้งานจริง

- [ ] เตรียม staging และ HTTPS พร้อมกำหนด environment, secrets และสิทธิ์เข้าถึงให้แยกจาก production
- [ ] ทดสอบ migration, สำรองและกู้คืนฐานข้อมูล รวมถึงแผน rollback บนสภาพแวดล้อมที่เหมาะสม
- [ ] รัน lint, tests, builds และทดสอบ workflow สำคัญด้วยบัญชีทุกบทบาทก่อน deploy
- [ ] ตรวจ tenant isolation, RBAC, การบันทึก audit และความปลอดภัยของ API ก่อน production

ข้อกำหนดที่คงไว้: ใช้ LINE โดยไม่เพิ่ม SMS, เก็บรูปไอคอนร้านเป็น URL ไม่เก็บไฟล์ และไม่ commit หรือ push โดยไม่ได้รับคำสั่งจากผู้ใช้

## Implementation Status

สถานะย้อนหลัง ณ วันที่ 2026-12-04

| Phase | สถานะ | ผลลัพธ์ |
|---|---|---|
| 0: Foundation | Complete | สร้าง `apps/dailywell-api` ด้วย NestJS/TypeScript, ConfigModule, Swagger, Helmet, CORS, compression และ health endpoints |
| 1: Database/Seed | Complete | เชื่อม Aiven PostgreSQL ผ่าน SSL และ apply DDL/seed v3.2: มี 35 ตารางใน schema `dailywell`, 2 tenants, 2 branches และ 5 subscription plans |
| 2: Identity, Tenant and RBAC | Complete | เพิ่ม DatabaseModule, JWT login, branch switch, PIN unlock, credential setup, RolesGuard, owner-only guard และ live health/auth verification แล้ว |
| 3: Branch, Catalog, BOM, Costing and Inventory | Complete | เพิ่ม branches, payment accounts, seasonality, catalog/BOM/costing และ atomic inventory movements/transfers พร้อม tenant/RBAC guards |
| 4: Promotion and POS | Complete | เพิ่ม promo evaluator/CRUD, order review/POS confirmation, BOM stock deduction, shift/Z-report, transfer alerts และ CSV export |
| 5: Delivery and Loyalty | Complete | เพิ่ม delivery fee/payout, settlement, members, point ledger และ cross-branch member package redemption |
| 6: Excel, Purge and Printing | Complete | เพิ่ม XLSX import/export, VAL BLOCK/WARNING, backup jobs, purge status/warning และ BT-58D print queue พร้อม payload guard |
| 7: Reports, Themes and LIFF API | Complete in Code | เพิ่ม daily/financial/BEP reports, theme APIs และ LINE-member registration โดยไม่ใช้ SMS |
| 8: Frontend PWA and LIFF UI | Complete | สร้าง Store PWA/LIFF, Login/Branch/POS, Backoffice, Owner-only Theme, QR member, wallet, BT-58D/barcode utilities และ PWA offline shell |
| 9: Production Hardening | Complete in Code | มี PWA offline worker, manifest, Dockerfiles, CI workflow, Google auth, refresh/force logout, BT-58D/barcode utilities และ standalone Next; external credentials/provider/hardware ต้องทดสอบจริงภายนอก |

## บันทึกแผนงานล่าสุด

อัปเดต: 2026-12-05

### ผลงานที่บันทึกแล้ว

- เวลาตรวจสอบล่าสุด: 2026-12-05

- Backend NestJS สามารถ build และรันภายใน workspace
- เชื่อม Aiven PostgreSQL ด้วย CA certificate และ verify TLS
- Database schema v3.2 มี 35 ตารางหลัก พร้อม seed 2 tenants, 2 branches และ 5 plans
- Authentication: JWT, PIN, branch switch, role guards และ Owner-only theme guard
- Business modules: catalog/BOM/costing, inventory, promotion, POS, order review, delivery, loyalty, Excel, purge และ print queue
- Store PWA: เชื่อม routes `/login`, `/pos`, `/backoffice/reports`, `/backoffice/catalog`, `/backoffice/excel`, `/backoffice/orders`, `/backoffice/members`, `/backoffice/delivery`, `/backoffice/themes`
- Store PWA โหลดธีม active ของร้านจาก API ทุกหน้า และอัปเดตเมื่อ session หรือสาขาเปลี่ยน; ธีมตั้งต้นเก็บในฐานข้อมูลและแก้ไขโดย Super Admin
- สำรองฐานข้อมูล Aiven และ apply migration สำหรับธีมแล้ว; ตรวจอ่านไฟล์สำรองได้ แต่ยังไม่ได้ทดสอบ restore
- ทดสอบธีมผ่าน HTTP ด้วยบัญชี Owner/Super Admin ใน PostgreSQL จำลอง รวมสิทธิ์ข้ามร้าน การรีเซ็ต และการคัดลอกธีมสำหรับร้านใหม่
- POS ป้องกันโปรโมชั่นเก่าทับตะกร้าและคงสาขาเดิมเมื่อสลับไม่สำเร็จ; Order Review ยืนยันบิลและตัด BOM ใน transaction เดียว พร้อมทดสอบบิลซ้ำและ stock rollback บนฐานจำลอง
- เพิ่มการตรวจ access/refresh token, force logout, ขอบเขตร้าน/สาขา และทดสอบซ่อนข้อมูลต้นทุนสำหรับ Cashier; Store ต่ออายุ session และจัดการ refresh พร้อมกัน
- LINE LIFF: ตรวจ ID token กับ LINE ฝั่ง API ก่อนสมัคร เข้าถึงสมาชิกหรือแลกสิทธิ์; สมัครสมาชิกใหม่ได้โดยไม่ใช้ SMS และไม่ผูกสมาชิกเดิมด้วยเบอร์โทรโดยอัตโนมัติ
- Store PWA และ LIFF มี cart review ที่ปรับจำนวนและหมายเหตุได้; LIFF preview ดึงราคาและโปรโมชั่นจากฐานข้อมูล; POS สร้างและยืนยัน `order-reviews` แบบ atomic
- Back-of-House จำกัด inventory/delivery/Excel ตามสาขาและบทบาท; Excel export/import ใช้ role guard และ tenant isolation
- Dev URLs: PWA `http://localhost:3001`, LIFF `http://localhost:3002`, Backend `http://localhost:3000`
- LIFF URL: `https://liff.line.me/2013006505-pkM9PTnZ`
- LINE channel IDs: LIFF `2013006505`, MINI App Developing `2013006540`, Review `2013006541`, Published `2013006542`; ต้องตั้ง API แยกตาม environment
- LINE Mini App URLs:
  - Developing: `https://miniapp.line.me/2013006540-Hy9Pf9oE`
  - Review: `https://miniapp.line.me/2013006541-fITX9aRu`
  - Published: `https://miniapp.line.me/2013006542-n9riEs4L`

### งานถัดไปตามลำดับ

1. เชื่อม `dailywell-store` กับ Backend จริงผ่าน JWT
   - ใช้ `/api/v1/auth/login`
   - เก็บและหมดอายุ session อย่างปลอดภัย
   - `/auth/switch-branch`
   - บังคับ redirect ตาม role

2. เชื่อม POS workflow
   - โหลดเมนูจาก `/api/v1/menu-items`
   - สร้าง order review ผ่าน `/api/v1/order-reviews`
   - แสดง promo และ totals
   - ยืนยัน POS order ผ่าน `/api/v1/pos/orders`
   - จัดการ transfer alert และ confirmed CSV

3. เชื่อมหน้า Back-of-House
   - branches, seasonality และ payment accounts
   - catalog, BOM, inventory และ costing
   - promotions
   - Excel import/export
   - financial 12-month/BEP
   - theme active/preset/reset

4. เชื่อม LINE LIFF จริง
   - ติดตั้งและ initialize LINE LIFF SDK
   - LINE login และ line user ID
   - สมัครสมาชิกด้วย LINE และเบอร์โทรติดต่อที่ไม่ได้ยืนยัน
   - member QR/barcode
   - member point/package wallet
   - coupon/reward redemption

5. เชื่อม hardware และ PWA production
   - BT-58D Bluetooth/Web Bluetooth
   - ESC/POS Thai payload
   - barcode scanner
   - PWA manifest, icons และ service worker
   - offline fallback

6. Production readiness
   - Google OIDC/refresh/force logout
   - integration และ E2E tests
   - tenant isolation และ role leak tests
   - Docker, CI/CD, migration และ secret manager
   - backup restore และ rollback drill

### งานที่ยังไม่ถือว่าเสร็จ

- PWA POS เชื่อม menu, branch, promo, order confirm, CSV, PWA offline shell, barcode และ BT-58D utility แล้ว; ทดสอบ stock/BOM บนฐานจำลองแล้ว แต่ยังต้องทดสอบ staging และอุปกรณ์จริงก่อน production
- Theme Live Preview เชื่อม active theme และ system default แล้ว; ทดสอบบันทึกและรีเซ็ตผ่าน HTTP ด้วยบัญชีจำลองแล้ว แต่ยังไม่ได้ทดสอบด้วยบัญชีจริงบน staging
- การทดสอบ tenant isolation และ role masking ครอบคลุมเส้นทาง auth, theme, catalog, branches และ POS ที่เกี่ยวข้อง ยังไม่ใช่ security audit ทุก endpoint
- LINE LIFF app ใช้ LIFF init/login/profile/isInClient/closeWindow/safe-area; ยังต้องทดสอบ LINE token จริงและเตรียม rate limiting ก่อน production
- สมาชิกเดิมที่ยังไม่เชื่อม LINE ต้องมีกระบวนการตรวจสอบโดยร้านก่อนเชื่อมบัญชี; การกรอกเบอร์โทรไม่ใช่หลักฐานยืนยันตัวตน
- แพ็กเกจที่ไม่อนุญาตข้ามสาขายังแลกผ่าน LIFF ไม่ได้ เพราะยังไม่มีสาขาต้นทางสำหรับตรวจสิทธิ์
- BT-58D ยังเป็น print job queue ไม่ใช่ Bluetooth integration
- Email/push warnings ยังไม่เชื่อม provider จริง
- Production deployment ยังไม่มี

หมายเหตุ: เครื่องพัฒนาปัจจุบันไม่มี Docker CLI แต่ติดตั้ง PostgreSQL client และเชื่อม Aiven ด้วย CA certificate และ certificate verification ได้แล้ว

## เอกสารอ้างอิง

- `DailyWell_SRS_v3.md`
- `srs_backend_rest_api_dailywell.md`
- `srs_store_management_web_app_pwa_dailywell.md`
- `srs_customer_portal_line_oa_line_liff_dailywell.md`
- `dailywell_database_ddl_seed_script_v3_2.sql`
- `DailyWell_Master_data.xlsx`

## การตัดสินใจด้านสถาปัตยกรรม

- Backend: NestJS + TypeScript
- Database: PostgreSQL บน Aiven
- ORM: Prisma
- Cache/Jobs: Redis + BullMQ
- Authentication: Google OIDC และ JWT/session
- Store PWA: Next.js + PWA
- Customer Portal: Next.js + LINE LIFF SDK
- Repository: monorepo โดยแยก Backend, Store PWA และ LINE LIFF ภายใต้ `apps/`
- API Contract: OpenAPI/Swagger และ generated TypeScript types
- Deployment: Environment แยก Development, Staging และ Production
- รูปแบบตาราง: ใช้ soft delete เป็นค่าเริ่มต้นทุกตารางหลัก

## Repository Structure

โครงสร้างแอปปัจจุบันใน monorepo:

```text
/apps/dailywell-api
/apps/dailywell-store
/apps/dailywell-liff
```

### dailywell-api

```text
src/
├── app/
├── auth/
├── tenants/
├── users/
├── rbac/
├── branches/
├── themes/
├── catalog/
├── inventory/
├── costing/
├── promos/
├── orders/
├── pos/
├── transfers/
├── deliveries/
├── members/
├── packages/
├── reports/
├── excel/
├── printing/
├── liff/
├── audit/
└── jobs/
```

### dailywell-store

ใช้ Next.js App Router สำหรับหน้าจัดการร้าน และแยก Front-of-House กับ Back-of-House ตาม permission:

```text
app/
├── pos/
├── members/
├── delivery/
├── shifts/
├── catalog/
├── inventory/
├── finance/
├── excel/
├── users/
├── super-admin/
├── themes/
└── auth/
```

### dailywell-liff

แยกหน้าและ API contract ฝั่งลูกค้าอย่างชัดเจนเพื่อป้องกันข้อมูลต้นทุนและข้อมูลภายใน:

```text
app/
├── auth/
├── member/
├── packages/
├── storefront/
├── cart/
└── payment/
```

## Phase 0: Foundation

**เป้าหมาย:** เตรียมโปรเจกต์ Backend ให้ build, test, migrate และเชื่อมฐานข้อมูลได้

### งาน

1. สร้าง NestJS project และกำหนด TypeScript strict mode
2. สร้าง Docker Compose สำหรับ PostgreSQL และ Redis ระหว่างพัฒนา
3. เชื่อม Aiven PostgreSQL ด้วย SSL และ environment variables
4. ตั้งค่า connection pool ภายใต้ขีดจำกัด 15 connections
5. ตั้งค่า environment schema และ secret management
6. ตั้ง global validation, exception filter, CORS และ request logging
7. ตั้ง Swagger/OpenAPI
8. ตั้ง Jest, Supertest และ test database
9. ตั้ง ESLint, Prettier, pnpm และ GitHub Actions
10. สร้าง health check และ readiness endpoint

### ข้อกำหนดฐานข้อมูล

- ห้าม hard-code database password
- ใช้ `DATABASE_URL`, `DB_SSL_MODE`, `DB_CA_CERT_PATH/BASE64` และ `DB_CONNECTION_LIMIT`
- คำนวณ pool size ไม่ให้รวมทุก instance เกิน limit ของฐานข้อมูล
- สร้าง migration เท่านั้น ห้ามแก้ฐานข้อมูล production โดย direct SQL

### Exit Criteria

- Backend start ได้ทั้ง development และ test
- เชื่อม PostgreSQL ผ่าน SSL ได้
- Migration และ rollback ทำงานได้
- Health check และ API docs ใช้งานได้
- CI ผ่าน lint, typecheck และ unit tests

## Phase 1: Database และ Seed

**เป้าหมาย:** แปลง DDL/Seed ปัจจุบันเป็น database version ที่ตรวจสอบได้

### งาน

1. แปลง SQL DDL เป็น migration ลำดับชัดเจน
2. เพิ่ม migration สำหรับทุกตารางหลักตาม SRS
3. รองรับ `is_deleted`, `deleted_at`, `deleted_by`, `created_at`, `updated_at`
4. เพิ่ม foreign keys และ index สำหรับ shop, branch, order และ created time
5. เพิ่ม unique constraints และ check constraints
6. สร้าง seed สำหรับ:
   - `SHP-DAILYWELL`
   - `SHP-BHOUSE`
   - `BR-01`
   - `BR-02`
   - owner account และ role เริ่มต้น
7. สร้าง seed จาก Master Data หากข้อมูลเหมาะกับ schema

### กลุ่มตารางหลัก

- Tenant, subscription plan, quota และ branch
- User, role และ user branch role
- Branch payment account และ seasonality
- Audit log
- Theme preset
- Ingredient, menu, recipe BOM
- Branch inventory และ stock movement
- Promotion package และ promotion item
- POS shift, POS order และ POS order item
- Transfer alert
- Delivery order และ platform fee
- Z-Report
- Member, point ledger และ member package
- Package usage log
- Printer และ print job
- Excel sync และ validation rule

### Exit Criteria

- Migration สร้างฐานข้อมูลจาก zero ได้
- Seed สร้าง BR-01 และ BR-02 ได้
- Soft delete และ audit fields ใช้งานได้
- มี database test เพื่อป้องกัน constraint regression

## Phase 2: Authentication, Tenant และ RBAC

**เป้าหมาย:** สร้าง security boundary และ tenant isolation ก่อนพัฒนา module อื่น

### งาน

1. Google Sign-In/OIDC
2. Email/password authentication
3. PIN lock/unlock และ shift switch
4. JWT/session พร้อม refresh และ force logout
5. Account suspend และ last login update
6. Tenant context และ branch context middleware
7. `SUPER_ADMIN`, `OWNER`, `MANAGER`, `CASHIER`, `KITCHEN_PREP`
8. Tenant isolation จาก JWT/session ไม่รับ shop ID จาก request
9. Data masking สำหรับต้นทุนและกำไร
10. Audit log สำหรับสร้าง แก้ไข ลบและสลับสิทธิ์

### Theme Security

- `GET /api/v1/themes/active` ดูได้ตามสิทธิ์ทั่วไป
- `PUT /api/v1/themes/active`, preset และ reset ต้องอนุญาตเฉพาะ `OWNER`
- `SUPER_ADMIN` ไม่แก้ไข theme ของ tenant
- `MANAGER`, `CASHIER` และ `KITCHEN_PREP` ไม่บันทึกหรือเปลี่ยน theme

### Exit Criteria

- Tenant A อ่านหรือแก้ Tenant B ไม่ได้
- ทุก protected endpoint มี RBAC test
- Cashier ไม่เห็น financial/cost data
- Theme mutation ถูกบังคับเฉพาะ Owner

## Phase 3: Branch, Catalog, BOM และ Costing

**เป้าหมาย:** สร้าง data layer และ engine สำหรับต้นทุน ราคา และ GP%

### งาน

1. Branch CRUD และ branch selection
2. Branch payment account CRUD
3. Seasonality และ OPEX schedules
4. Ingredient catalog CRUD
5. Menu catalog CRUD
6. Recipe BOM CRUD
7. % waste calculation
8. Ingredient/package cost calculation
9. GP% calculation
10. Delivery price and VAT scenarios
11. BEP calculation

### Baseline

- Target GP%: `49.47%`
- Variable cost: `50.53%`
- Average ticket: `65.00` THB
- BR-01 และ BR-02 เปิดทุกวัน 10:00-18:30 ตาม SRS
- รองรับ 216 วันขายต่อปี

### Exit Criteria

- Unit test สำหรับ costing, waste, GP% และ BEP
- BOM ใช้ decimal type ไม่ใช้ binary floating point
- API ซ่อนข้อมูลต้นทุนจาก Cashier และ LIFF

## Phase 4: Inventory และ Promotion Packages

**เป้าหมาย:** สร้าง stock engine และ promotion engine ที่ atomic

### งาน

1. Branch inventory read และ movement
2. Stock transfer ระหว่างสาขา
3. Prevent negative stock
4. Stock movement audit
5. Promotion package CRUD
6. `BUNDLE_DISCOUNT`
7. `BUY_X_GET_Y_FREE`
8. Promotion branch, season และ date range
9. Cart evaluation
10. Free-item and packaging deduction
11. Separate promotion discount/cost reporting

### Promotion Rules

- ราคา net total ต้องไม่ติดลบ
- ตัดสต็อกของสินค้าขายและสินค้าฟรีตาม BOM
- ตัดบรรจุภัณฑ์ของสินค้าฟรีด้วย
- บันทึกส่วนลดและต้นทุนฟรีแยกจากต้นทุนเมนูปกติ
- บรรทัด promotion ต้องรองรับสินค้าราคาต่ำสุดตามที่ config ระบุ

### Exit Criteria

- Stock transfer ใช้ transaction และ row lock
- Concurrent sale ป้องกัน overselling
- Promotion calculation มี test ครบทั้งสองแบบ
- BOM deduction สามารถทดสอบซ้ำได้

## Phase 5: POS, Orders และ Transfer Alerts

**เป้าหมาย:** สร้างกระบวนการขายจาก cart จนถึงยืนยันบิล

### งาน

1. Customer order review
2. KEEP, EDIT_QTY และ REMOVE
3. Product and promotion evaluation
4. SUBTOTAL, DISCOUNT, PKG_PROMO และ NET_TOTAL
5. Payment method selection
6. POS order creation และ void
7. Confirm order พร้อม atomic stock deduction
8. Transfer alert lifecycle
9. Transfer received history และ clearing
10. CSV export ของบิลยืนยันวันนี้
11. QR/payment account attachment ใน order summary

### CSV Requirements

- Encoding UTF-8 with BOM `\uFEFF`
- Column: `time, order_code, branch_code, customer_name, payment_method, net_total_thb`
- Escape comma และ double quote ตาม CSV standard
- ชื่อไฟล์: `confirmed_orders_<branch>_<YYYYMMDD>.csv`

### Exit Criteria

- ยืนยันบิลอัตโนมัติด้วย transaction
- Failure path ไม่ตัด inventory และไม่สร้างบิล
- Void/rerun มีสถานะ audit
- CSV encoding และ escaping ผ่าน test

## Phase 6: Delivery, Members และ Z-Report

**เป้าหมาย:** ครอบคลุม operation ข้ามสาขาและการปิดกะ

### งาน

1. LINE MAN วงใน และ GrabFood order import
2. Platform fee and VAT calculation
3. Delivery settlement
4. Member lookup และ registration
5. Point earning/redeem
6. Member package assign/redeem
7. Package cross-branch usage
8. Shift open/close
9. Z-Report
10. Daily performance
11. Compare sales กับ seasonal BEP

### Exit Criteria

- Delivery GP และ VAT คำนวณถูก
- Delivery slip ไม่เผย GP%/ต้นทุน
- Package usage ทำงาน cross-branch ได้
- Z-Report reconcile ได้กับ confirmed orders

## Phase 7: Excel Import/Export และ Purge Jobs

**เป้าหมาย:** รองรับไฟล์ Excel, validation และ data lifecycle

### งาน

1. Import/export/sync Excel
2. Backup before overwrite
3. Validation rule engine `VAL-01` ถึง `VAL-39`
4. แยกผลเป็น BLOCK/WARNING
5. Import job status และ audit
6. Purge status tracking
7. 30, 14, 7 และ 1-day warnings
8. 24-hour final warning
9. Purge exemption สำหรับ paid/current plan และ special plan
10. Hard delete เฉพาะ SUPER_ADMIN

### Exit Criteria

- ทุก import ทำงานภายใน transaction
- Backup ถูกสร้างก่อนเขียนข้อมูลทับ
- BLOCK ปฏิเสธแถวหรือไฟล์ตามกฎ
- WARNING ไม่ผิดพลาดข้อมูลแต่แจ้งผู้ใช้
- Scheduled job มี dead-letter/retry mechanism

## Phase 8: Printing และ LINE LIFF

**เป้าหมาย:** เตรียมจุดเชื่อมต่อกับ BT-58D และ Customer Portal

### งาน

1. Print job queue
2. BT-58D ESC/POS payload
3. Thai text และ ฿ rendering plan
4. Offline/reconnect notification
5. POS receipt
6. Delivery slip ที่ไม่มีต้นทุน/GP
7. Z-Report print
8. LINE LIFF authentication
9. LINE member registration without SMS
10. Member card QR/barcode
11. Package wallet
12. Coupon/reward redemption
13. Storefront, cart, payment account และ theme API

### Exit Criteria

- Print job retry และ connection status ทำงานได้
- Delivery slip payload ไม่มีข้อมูลต้นทุนและ GP%
- LIFF payload ไม่มีข้อมูลหลังบ้าน
- Theme sync ประยุกต์ตามร้าน/สาขา

## Frontend Delivery Plan

## Store PWA

### Sprint: Store Foundation

- Next.js setup และ PWA manifest
- Authentication และ PIN lock
- Branch switcher
- Role-based route guard
- Design System v2.0 CSS tokens
- Light/dark theme
- responsive iPad/Desktop layout

### Sprint: POS Front-of-House

- Order review
- Cart action และ totals
- Branch payment account
- Transfer alert toast/chime/history
- Confirmed order table
- CSV export
- Member lookup
- Delivery order
- Z-Report

### Sprint: Back-of-House

- Branch and seasonality
- Catalog and BOM
- Costing and GP% dashboard
- Inventory and transfer
- Promotion package editor
- Excel import/report
- User/RBAC/PIN
- Audit log
- Super Admin dashboard
- Theme settings และ live preview

### Theme Requirements

- Primary presets: Emerald, BHouse Warm, Ocean Mint, Warm Amber
- Secondary color presets และ custom picker
- Font 14, 16, 18 และ 20 px
- Card/element radius
- Depth lift 0-8 px
- Shadow soft/gentle/none
- ทุกการเปลี่ยนแปลงสะท้อนผ่าน CSS variables
- เฉพาะ Owner จัดการ theme ได้

## LINE LIFF

### Sprint: Customer Foundation

- LIFF SDK setup
- LINE login
- LINE member registration
- Member profile

### Sprint: Customer Transactions

- Digital member card
- QR/barcode
- Point history
- Package wallet
- Coupon/reward redemption
- Product catalog
- Cart review
- KEEP/EDIT_QTY/REMOVE
- Branch/payment account
- Automatic theme sync

### Privacy Requirement

LIFF API ต้องห้ามส่ง:

- GP%
- Ingredient cost
- Packaging cost
- Net profit
- BEP
- OPEX
- Internal audit data
- Promotion cost logic ที่ไม่จำเป็นสำหรับลูกค้า

## API Implementation Sequence

1. `POST /api/v1/auth/google`
2. `POST /api/v1/auth/login`
3. `POST /api/v1/auth/switch-branch`
4. `GET/PATCH /api/v1/tenants/current`
5. `GET/POST/PATCH /api/v1/users`
6. `GET/PUT /api/v1/themes/active`
7. `GET/POST /api/v1/themes/presets`
8. `POST /api/v1/themes/reset-default`
9. Branch/payment/seasonality endpoints
10. Ingredient/menu/BOM endpoints
11. Inventory and transfer endpoints
12. Promotion package and evaluation endpoints
13. Order review, confirm และ POS shift endpoints
14. Transfer alert และ CSV export
15. Delivery และ Z-Report
16. Member, point และ package endpoints
17. Report, Excel และ print endpoints
18. LIFF auth/storefront endpoints

## Testing Strategy

### Unit Tests

- Costing และ waste
- GP%
- BEP
- Promotion evaluation
- CSV escaping
- VAT และ platform fee
- Date/season rule
- Theme payload validation

### Integration Tests

- PostgreSQL migrations
- Transaction rollback
- Soft delete
- RBAC guard
- Tenant isolation
- Stock deduction
- Package redemption
- Order confirmation
- Excel import

### Concurrency Tests

- Stock deduction แบบ parallel sale
- Package redemption
- Duplicate order prevention
- Promotion evaluation
- Print job duplicate

### Frontend Tests

- Vitest สำหรับ domain/component logic
- Playwright สำหรับ POS และ LIFF critical flows
- Responsive test บน iPad and desktop viewport
- Light/dark and theme live preview test

### Security Tests

- Cross-tenant IDOR
- Role bypass
- Cashier cost exposure
- LIFF cost exposure
- Theme mutation authorization
- JWT/session invalidation
- SQL injection/path traversal
- File upload validation

## CI/CD และ Release

1. Pull request CI: lint, typecheck, test และ migration check
2. Build Docker image สำหรับ API
3. Build Next.js PWA และ LIFF
4. Deploy Development และ Staging
5. Migration review ก่อน production
6. Database backup ก่อน migration/write
7. Automated test และ smoke test
8. Canary/rolling deployment
9. Observability alert
10. Production rollback procedure

## Observability

- Structured JSON logs
- Correlation/request ID
- Audit log
- Database slow query monitoring
- Connection pool monitoring
- Queue metrics
- Printer offline/queue alert
- Authentication failure alert
- Import failure alert
- Backup verification

## Production Security

- HTTPS/TLS ทั้ง public traffic
- PostgreSQL SSL mode require
- Database CA verification
- Secrets ผ่าน environment/secret manager
- Never log password/PIN/token
- Body size limits
- Rate limiting
- File upload size/type restrictions
- PII data minimization
- Data retention และ purge policy
- Hard delete restricted to Super Admin

## Milestone Sequence

### Milestone 1: Platform Foundation

- NestJS และ CI
- PostgreSQL migrations
- Docker
- Swagger
- Health check

### Milestone 2: Identity และ Authorization

- OIDC/login/PIN
- Tenant/branch context
- RBAC และ audit
- Theme authorization

### Milestone 3: Catalog และ Operations Data

- Branch
- Catalog/BOM
- Costing/GP/BEP
- Inventory

### Milestone 4: Promotion และ POS

- Promotion engine
- Order review
- Stock deduction
- POS confirmation
- CSV export
- Transfer alert

### Milestone 5: Delivery และ Financial Close

- Delivery settlement
- Members/packages
- Z-Report
- Daily/financial reports

### Milestone 6: Excel และ Lifecycle

- Import/export
- VAL-01 ถึง VAL-39
- Backup
- Purge warnings

### Milestone 7: Printer และ LIFF

- Print jobs
- BT-58D
- LINE login and registration
- Customer portal APIs

### Milestone 8: Store PWA

- PWA foundation
- POS flows
- Back-of-house flows
- Theme live preview
- Mobile/tablet test

### Milestone 9: Production Readiness

- Security audit
- Load test
- Backup/restore test
- Observability
- Deployment และ rollback
- UAT at BR-01 and BR-02

## Definition of Done

โปรเจกต์ถือว่าสำเร็จเมื่อตรงตามเงื่อนไขต่อไปนี้:

- Cross-tenant isolation ผ่าน test
- ทุก protected endpoint มี role guard
- Cashier ไม่เข้าถึงต้นทุนหรือกำไร
- LIFF ไม่มี internal cost หรือ GP data
- Theme mutation ทำได้เฉพาะ Owner ของร้าน
- Confirmed order และ stock deduction atomic
- Promotion free item ตัด BOM และ packaging ถูกต้อง
- Excel import backup and validate transaction ได้
- CSV export เป็น UTF-8 BOM และ escape ถูกต้อง
- Z-Report reconcile กับ orders ของกะ
- Printer queue มี retry และ offline state
- Migration rollback และ backup restore ผ่าน test
- PWA ทำงานบน iPadOS/Desktop
- LIFF ทำงานบนมือถือ LINE
- CI/CD ผ่านและมี production observability
