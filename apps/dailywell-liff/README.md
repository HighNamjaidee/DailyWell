This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## DailyWell LINE Configuration

- กำหนด `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SHOP_CODE`, `NEXT_PUBLIC_BRANCH_CODE` และ `NEXT_PUBLIC_LIFF_ID` ตามสภาพแวดล้อมใน `.env.example`
- LINE channel ที่ใช้กับ LIFF ต้องเปิด scope `openid` และตรงกับ `LINE_LOGIN_CHANNEL_ID` ของ API
- ข้อมูลสมาชิกและการแลกสิทธิ์ใช้ LINE ID token ที่ Backend ตรวจสอบกับ LINE
- สมัครสมาชิกใหม่โดยกรอกเบอร์โทรติดต่อที่ไม่ได้ยืนยัน ไม่ใช้ SMS และไม่เชื่อมสมาชิกเดิมด้วยเบอร์โทรโดยอัตโนมัติ

| Environment | API `LINE_LOGIN_CHANNEL_ID` |
|---|---|
| LIFF | `2013006505` |
| MINI App Developing | `2013006540` |
| MINI App Review | `2013006541` |
| MINI App Published | `2013006542` |

แต่ละ environment ต้องตั้งค่า API ให้ตรงกับ LINE channel ที่ออก token และใช้ LIFF ID ของ environment นั้นจาก LINE Developers Console ไม่ควรใช้ API ที่กำหนด channel เดียวร่วมกันข้าม environment

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
