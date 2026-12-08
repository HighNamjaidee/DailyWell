'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CreditCard, Save, Upload } from 'lucide-react';
import { apiRequest, getSession } from '@/lib/api';

type Branch = { branch_code: string; branch_name: string };
type Account = {
  account_id?: number;
  account_rule_id?: string;
  branch_name?: string;
  promptpay_type: 'PHONE' | 'NATIONAL_ID' | 'EWALLET' | 'NONE';
  promptpay_id: string;
  bank_name: string;
  bank_account_no: string;
  bank_account_name: string;
  qr_payload_or_url: string;
  is_primary_account: boolean;
  status: 'ACTIVE' | 'STANDBY' | 'INACTIVE';
};

export default function PaymentSettingsPage() {
  const router = useRouter();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [selectedBranch, setSelectedBranch] = useState('');
  const [account, setAccount] = useState<Account>({
    promptpay_type: 'PHONE', promptpay_id: '', bank_name: '', bank_account_no: '',
    bank_account_name: '', qr_payload_or_url: '', is_primary_account: true, status: 'ACTIVE',
  });
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingQr, setUploadingQr] = useState(false);
  const [qrFile, setQrFile] = useState<File | null>(null);

  useEffect(() => {
    const session = getSession();
    if (!session) { router.replace('/login'); return; }
    if (!['OWNER', 'SUPER_ADMIN'].includes(session.user.role)) { router.replace('/backoffice'); return; }
    apiRequest<Branch[]>('/branches')
      .then((result) => {
        const list = Array.isArray(result) ? result : [];
        setBranches(list);
        setSelectedBranch(session.user.branchCode !== 'ALL' ? session.user.branchCode : list[0]?.branch_code ?? '');
      })
      .catch((error) => setMessage(error instanceof Error ? error.message : 'โหลดสาขาไม่สำเร็จ'));
  }, [router]);

  useEffect(() => {
    if (!selectedBranch) return;
    apiRequest<Account[]>(`/branches/${encodeURIComponent(selectedBranch)}/payment-accounts`)
      .then((result) => {
        const current = Array.isArray(result) ? result[0] : null;
        setAccount(current ? {
          ...current,
          promptpay_id: current.promptpay_id ?? '',
          bank_name: current.bank_name ?? '',
          bank_account_no: current.bank_account_no ?? '',
          bank_account_name: current.bank_account_name ?? '',
          qr_payload_or_url: current.qr_payload_or_url ?? '',
        } : {
          promptpay_type: 'PHONE', promptpay_id: '', bank_name: '', bank_account_no: '',
          bank_account_name: '', qr_payload_or_url: '', is_primary_account: true, status: 'ACTIVE',
        });
        setMessage('');
      })
      .catch((error) => setMessage(error instanceof Error ? error.message : 'โหลดบัญชีรับเงินไม่สำเร็จ'));
  }, [selectedBranch]);

  async function uploadQr() {
    if (!selectedBranch) { setMessage('กรุณาเลือกสาขา'); return; }
    if (!qrFile) { setMessage('กรุณาเลือกไฟล์ QR ก่อนอัปโหลด'); return; }
    setUploadingQr(true); setMessage('');
    try {
      const form = new FormData();
      form.append('file', qrFile);
      const result = await apiRequest<{ qr_payload_or_url: string }>(
        `/branches/${encodeURIComponent(selectedBranch)}/payment-accounts/qr-upload`,
        { method: 'POST', body: form },
      );
      setAccount((current) => ({ ...current, qr_payload_or_url: result.qr_payload_or_url }));
      setMessage('อัปโหลด QR ไปยัง Cloudinary และบันทึก URL แล้ว');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'อัปโหลด QR ไม่สำเร็จ');
    } finally {
      setUploadingQr(false);
    }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedBranch) { setMessage('กรุณาเลือกสาขา'); return; }
    setSaving(true); setMessage('');
    try {
      await apiRequest(`/branches/${encodeURIComponent(selectedBranch)}/payment-accounts`, {
        method: 'PUT',
        body: JSON.stringify({ accounts: [account] }),
      });
      setMessage('บันทึกช่องทางการจ่ายเงินแล้ว');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'บันทึกไม่สำเร็จ');
    } finally { setSaving(false); }
  }

  const inputClass = 'mt-1.5 h-11 w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 text-sm';
  return (
    <main className="mx-auto max-w-5xl px-5 py-6 md:px-10 md:py-10">
      <header><p className="text-sm font-semibold text-[var(--text-secondary)]">ศูนย์ควบคุมระบบ</p><h1 className="mt-1 text-2xl font-semibold">ตั้งค่าช่องทางการจ่ายเงิน</h1></header>
      {message && <p role="status" className="mt-4 rounded-lg bg-[var(--bg-subtle)] p-3 text-sm">{message}</p>}
      {branches.length > 1 && <label className="mt-6 block max-w-md text-sm font-semibold">สาขา<select className={inputClass} value={selectedBranch} onChange={(event) => setSelectedBranch(event.target.value)}>{branches.map((branch) => <option key={branch.branch_code} value={branch.branch_code}>{branch.branch_code} · {branch.branch_name}</option>)}</select></label>}
      {selectedBranch && <form onSubmit={save} className="dw-card mt-6 p-5 sm:p-6">
        <div className="flex items-center gap-2"><CreditCard className="h-5 w-5 text-[var(--accent)]" /><h2 className="font-semibold">บัญชีรับเงินประจำสาขา {selectedBranch}</h2></div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-semibold">ธนาคาร<input className={inputClass} value={account.bank_name} onChange={(event) => setAccount({ ...account, bank_name: event.target.value })} /></label>
          <label className="text-sm font-semibold">เลขที่บัญชี<input className={inputClass} value={account.bank_account_no} onChange={(event) => setAccount({ ...account, bank_account_no: event.target.value })} /></label>
          <label className="text-sm font-semibold">ชื่อบัญชี<input className={inputClass} value={account.bank_account_name} onChange={(event) => setAccount({ ...account, bank_account_name: event.target.value })} /></label>
          <label className="text-sm font-semibold">ประเภทพร้อมเพย์<select className={inputClass} value={account.promptpay_type} onChange={(event) => setAccount({ ...account, promptpay_type: event.target.value as Account['promptpay_type'] })}><option value="PHONE">เบอร์โทรศัพท์</option><option value="NATIONAL_ID">เลขบัตรประชาชน</option><option value="EWALLET">อีวอลเล็ต</option><option value="NONE">ไม่ระบุ</option></select></label>
          <label className="text-sm font-semibold">หมายเลขพร้อมเพย์<input className={inputClass} value={account.promptpay_id} onChange={(event) => setAccount({ ...account, promptpay_id: event.target.value })} /></label>
          <div className="text-sm font-semibold sm:col-span-2">อัปโหลด QR Payload
            <div className="mt-1.5 flex flex-wrap items-center gap-3">
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(event) => setQrFile(event.target.files?.[0] ?? null)}
                className="h-11 min-w-0 flex-1 rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3 py-2 text-sm"
              />
              <button type="button" disabled={uploadingQr || !qrFile} onClick={() => void uploadQr()} className="dw-primary flex h-11 items-center gap-2 px-4 text-sm font-semibold"><Upload className="h-4 w-4" />{uploadingQr ? 'กำลังอัปโหลด...' : 'อัปโหลด QR'}</button>
            </div>
            {account.qr_payload_or_url && <a href={account.qr_payload_or_url} target="_blank" rel="noreferrer" className="mt-2 block text-xs text-[var(--accent)] underline">ดู QR ที่บันทึกไว้</a>}
          </div>
          <label className="text-sm font-semibold">สถานะ<select className={inputClass} value={account.status} onChange={(event) => setAccount({ ...account, status: event.target.value as Account['status'] })}><option value="ACTIVE">ACTIVE</option><option value="STANDBY">STANDBY</option><option value="INACTIVE">INACTIVE</option></select></label>
        </div>
        <button type="submit" disabled={saving} className="dw-primary mt-5 flex h-11 items-center gap-2 px-5 text-sm font-semibold"><Save className="h-4 w-4" />{saving ? 'กำลังบันทึก...' : 'บันทึกช่องทางชำระเงิน'}</button>
      </form>}
    </main>
  );
}
