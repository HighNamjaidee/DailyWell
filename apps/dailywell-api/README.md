<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## DailyWell API setup

### Environment

สร้าง `.env` จาก `.env.example` และตั้งค่าต่อไปนี้:

- `DATABASE_URL`
- `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`
- `DB_CA_CERT_PATH=ca.pem`
- `JWT_SECRET` เป็นค่า random ยาวอย่างน้อย 32 ตัวอักษร

### Authentication endpoints

- `POST /api/v1/auth/login`
- `POST /api/v1/auth/switch-branch`
- `POST /api/v1/auth/unlock-pin`
- `POST /api/v1/auth/users/:userCode/credentials` (`OWNER` หรือ `SUPER_ADMIN`)
- `GET /api/v1/health/liveness`
- `GET /api/v1/health/readiness`
- Swagger: `GET /docs`

### ข้อมูลร้าน

- `GET /api/v1/tenants/current/branding` ส่งชื่อร้าน ชื่อแบรนด์ และ URL ไอคอนสำหรับผู้ใช้ที่เข้าสู่ระบบ
- `GET` และ `PATCH /api/v1/tenants/current/profile` สำหรับ `OWNER` และ `SUPER_ADMIN` ของร้านปัจจุบัน รองรับชื่อร้าน ชื่อแบรนด์ รายละเอียด ช่องทางติดต่อ เว็บไซต์ และ URL ไอคอน HTTP(S) โดยไม่จัดเก็บไฟล์รูป
- ตรวจสอบ `DATABASE_URL` และสำรองฐานข้อมูลตามนโยบายก่อนรัน `pnpm prisma:deploy` เพื่อใช้ migration โปรไฟล์ร้าน

### วัตถุดิบและบรรจุภัณฑ์

- `GET /api/v1/ingredients` ส่งรายการของร้านปัจจุบัน โดยแยกชนิดด้วย `item_scope` (`INGREDIENT` หรือ `PACKAGING`) และซ่อนต้นทุนจาก `CASHIER`/`KITCHEN_PREP`
- `POST /api/v1/ingredients` และ `PATCH /api/v1/ingredients/:ingredientId` สงวนให้ `OWNER` และ `SUPER_ADMIN`; ระบบสร้าง numeric ID และไม่รับรหัสรายการจากผู้เรียก

### รหัสธุรกิจและ ID ภายใน

- ใช้รหัสธุรกิจเฉพาะสาขา (`BR-0001`), โปรโมชัน (`PROMO-0001`), ออเดอร์ (`ORD-0001`) และพนักงาน (`EMP-0001`); ตัวนับแยกตามร้านและประเภท และไม่ reset จุดสร้างสาขายังไม่มี API ในปัจจุบัน
- หมวดหมู่ แท็ก เมนู วัตถุดิบ สมาชิก แพ็กเกจ ธีม กะ รายงานปิดกะ และบัญชีรับเงินใช้ numeric ID ภายใน โดย migration รักษาความสัมพันธ์กับข้อมูลเดิม
- Catalog แสดงรหัสสินค้า เช่น `ICE-01` จากตัวย่อหมวดหมู่และเลขแยกตามร้านและหมวดหมู่ โดยยังใช้ `menu_id` อ้างอิงภายใน ตัวย่อของหมวดหมู่เดิมเป็นค่าชั่วคราวและแก้ได้ในหน้าจัดการหมวดหมู่ การเปลี่ยนตัวย่อหรือย้ายหมวดหมู่จะเปลี่ยนรหัสที่แสดง และเลขที่ว่างจะถูกนำกลับมาใช้
- `shop_code` และ `plan_code` คงไว้เป็นข้อมูลภายในสำหรับ tenancy และสิทธิ์ แต่ไม่แสดงในหน้าจอผู้ใช้
- รหัสออเดอร์จากแพลตฟอร์ม Delivery คงไว้เป็นข้อมูลอ้างอิงสำหรับจับคู่และตรวจสอบ settlement แต่ไม่แสดงในหน้าจอ
- ใช้ migration ตามลำดับด้วย `pnpm prisma:deploy`; migration identifier เป็นแบบ forward-only และไม่แก้ initial migration
- หากติดตั้งด้วย `dailywell_database_ddl_seed_script_v3_2.sql` แบบ standalone ต้องรัน migrations `202612100005_catalog_display_codes`, `202612100007_menu_stock_deduction` และ `202612100008_manual_order_discount` ต่อหนึ่งครั้งก่อนใช้งาน Catalog, stock deduction หรือส่วนลด POS; สคริปต์ standalone ไม่ได้บันทึกประวัติ Prisma migrations

### LINE LIFF

- ตั้ง `LINE_LOGIN_CHANNEL_ID` ให้ตรงกับ LINE Login channel ที่ออก ID token และเปิด scope `openid` ใน LIFF
- `POST /api/v1/liff/auth` และ `POST /api/v1/liff/register` รับ `id_token`; `GET /api/v1/liff/me` และ `POST /api/v1/liff/coupons/redeem` ต้องส่ง `Authorization: Bearer <LINE ID token>`
- ระบบตรวจ ID token กับ LINE และกำหนดสมาชิกจากบัญชี LINE ที่ผูกไว้ ไม่ใช้ ID สมาชิกจากผู้เรียกเป็นหลักฐานยืนยันตัวตน
- สมัครสมาชิกใหม่ด้วยบัญชี LINE และเบอร์โทรติดต่อโดยไม่ส่ง SMS; เบอร์โทรไม่ได้รับการยืนยันและใช้ยืนยันสิทธิ์ไม่ได้
- หากเบอร์โทรตรงกับสมาชิกเดิม ระบบจะไม่ผูกบัญชีโดยอัตโนมัติ ต้องมีกระบวนการตรวจสอบโดยร้านแยกต่างหาก
- แพ็กเกจที่ `cross_branch_valid=false` ยังแลกผ่าน LIFF ไม่ได้ เพราะยังไม่มีข้อมูลสาขาต้นทางให้ตรวจสอบ

## Project setup

```bash
$ pnpm install
```

## Compile and run the project

```bash
# development
$ pnpm run start

# watch mode
$ pnpm run start:dev

# production mode
$ pnpm run start:prod
```

## Run tests

```bash
# unit tests
$ pnpm run test

# e2e tests
$ pnpm run test:e2e

# test coverage
$ pnpm run test:cov
```

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ pnpm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Observability

In production applications, observability is essential for understanding how your system behaves, detecting issues early, and maintaining reliable performance.

[NestJS Observe](https://observe.nestjs.com) automatically instruments your NestJS application, giving you deep visibility into your system with minimal setup:

- **Distributed tracing:** Follow requests across services and understand how they flow through your system.
- **Waterfall analysis:** Visualize request execution and identify slow operations, bottlenecks, and unexpected delays.
- **Performance analysis:** Analyze application performance in real time and quickly pinpoint areas that need optimization.
- **Metrics:** Track key application and infrastructure metrics to understand system health and performance trends.
- **Logging:** Centralize and correlate logs with traces and other telemetry to make debugging easier.
- **Error tracking:** Detect errors quickly and investigate their root causes with the surrounding context.
- **SLA monitoring:** Track service-level objectives and identify when your application is approaching or exceeding defined thresholds.
- **Alarms and alerts:** Set up alerts for critical errors, performance degradation, SLA violations, and other anomalies so your team can react quickly.

To add it to this project, run this and approve the code it prints at [observe.nestjs.com/link](https://observe.nestjs.com/link) - signing up for free if you have no account:

```bash
$ npx @nestjs/observe link
```

It installs `@nestjs/observe`, wires it into `AppModule` and `main.ts`, and writes the app key and secret into `.env`, which every `nest start` script (`start`, `start:dev`, `start:debug`) then loads. In production, set `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` in the environment instead.

Or do it by hand:

```bash
$ pnpm install @nestjs/observe
```

Then follow the [setup guide](https://docs.nestjs.com/observability/sdk) - it takes a single import and an app key.

The free plan needs no payment details and covers 300,000 events a month. You can also browse the [live demo](https://www.observe-demo.nestjs.com/dashboard) first - the whole dashboard over a busy service's data, with nothing to install.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Auto-instrument your application with [NestJS Observe](https://observe.nestjs.com). Distributed tracing, metrics, and logging made easy. Error tracking and performance monitoring for your NestJS applications.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).
