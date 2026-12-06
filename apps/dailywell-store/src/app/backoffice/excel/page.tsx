'use client';

import { useEffect, useState } from 'react';
import { apiRequest, downloadApi, getSession } from '@/lib/api';

export default function ExcelPage() {
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [jobs, setJobs] = useState<Record<string, unknown>[]>([]);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!getSession()) return;
    apiRequest<Record<string, unknown>[]>('/excel/jobs').then(setJobs).catch(() => setJobs([]));
  }, []);

  async function upload() {
    if (!file) return;
    const session = getSession();
    const baseUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000/api/v1';
    const form = new FormData();
    form.append('file', file);
    try {
      const response = await fetch(`${baseUrl}/excel/import`, {
        method: 'POST',
        headers: session?.accessToken ? { Authorization: `Bearer ${session.accessToken}` } : {},
        body: form,
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message ?? 'นำเข้าไม่สำเร็จ');
      setResult(payload);
      setMessage(payload.status === 'REJECTED' ? 'ไฟล์ถูกปฏิเสธตาม BLOCK rules' : 'นำเข้า Excel สำเร็จ');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'นำเข้าไม่สำเร็จ');
    }
  }

  async function exportExcel() {
    await downloadApi('/excel/export', 'dailywell-export.xlsx');
  }

  return (
    <main className="min-h-screen px-5 py-6 md:px-10 md:py-10">
      <header><p className="text-sm font-semibold text-[var(--text-secondary)]">BACK-OF-HOUSE</p><h1 className="mt-1 text-2xl font-semibold">Excel Import / Export</h1></header>
      <section className="dw-card mt-8 p-5">
        <input className="block w-full" type="file" accept=".xlsx" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
        <div className="mt-4 flex gap-3"><button className="dw-primary h-11 px-5 font-semibold" onClick={upload}>นำเข้า</button><button className="dw-card h-11 px-5 font-semibold" onClick={exportExcel}>ส่งออก Excel</button></div>
        {message && <p className="mt-4 text-sm font-semibold" role="status">{message}</p>}
        {result && <pre className="mt-4 overflow-auto rounded-md bg-[var(--bg-subtle)] p-4 text-xs">{JSON.stringify(result, null, 2)}</pre>}
      </section>
      <section className="dw-card mt-6 p-5"><h2 className="font-semibold">ประวัติ Sync Jobs</h2>{jobs.length ? <ul className="mt-3 space-y-2 text-sm">{jobs.map((job) => <li key={String(job.sync_job_id)}>{String(job.direction)} · {String(job.status)} · {String(job.file_name)}</li>)}</ul> : <p className="mt-3 text-sm text-[var(--text-secondary)]">ยังไม่มีรายการ</p>}</section>
    </main>
  );
}
