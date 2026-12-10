"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { ArrowLeft, KeyRound, Pencil, Plus, Search } from "lucide-react";
import { apiRequest, getSession } from "@/lib/api";

type Staff = {
  user_code: string;
  full_name: string;
  email: string | null;
  role_code: string;
  branch_scope: string;
  is_active: boolean;
};
type StaffForm = {
  user_code?: string;
  full_name: string;
  email: string;
  role_code: string;
  branch_scope: string;
  is_active: boolean;
  password: string;
};
type Branch = { branch_code: string; branch_name: string };
const roleLabels: Record<string, string> = {
  SUPER_ADMIN: "ผู้ดูแลระบบ",
  OWNER: "เจ้าของร้าน",
  MANAGER: "ผู้จัดการ",
  CASHIER: "แคชเชียร์",
  KITCHEN_PREP: "พนักงานครัว",
};

function subscribeToSession(callback: () => void) {
  window.addEventListener("dailywell-session-change", callback);
  return () => window.removeEventListener("dailywell-session-change", callback);
}

export default function UsersPage() {
  const router = useRouter();
  const session = useSyncExternalStore(
    subscribeToSession,
    getSession,
    () => null,
  );
  const [users, setUsers] = useState<Staff[] | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [form, setForm] = useState<StaffForm | null>(null);
  const role = session?.user.role;
  const branch = session?.user.branchCode;
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Staff | null>(null);
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const session = getSession();
    if (!session) {
      router.replace("/login");
      return;
    }
    if (!["OWNER", "MANAGER", "SUPER_ADMIN"].includes(session.user.role)) {
      router.replace("/backoffice");
      return;
    }
    apiRequest<Staff[]>("/auth/users")
      .then(setUsers)
      .catch(() => {
        setUsers([]);
        setMessage("ไม่สามารถโหลดรายชื่อผู้ใช้ได้");
      });
    apiRequest<Branch[]>("/branches")
      .then((result) => setBranches(Array.isArray(result) ? result : []))
      .catch(() => setBranches([]));
  }, [router]);

  function canEdit(user: Staff) {
    if (role === "SUPER_ADMIN") return true;
    if (user.role_code === "SUPER_ADMIN") return false;
    if (role === "OWNER") return true;
    return (
      role === "MANAGER" &&
      branch !== "ALL" &&
      ["CASHIER", "KITCHEN_PREP"].includes(user.role_code) &&
      user.branch_scope === branch
    );
  }

  async function saveCredentials(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || (!password && !pin)) {
      setMessage("กรุณาระบุรหัสผ่านหรือ PIN");
      return;
    }
    if (pin && !/^\d{6}$/.test(pin)) {
      setMessage("PIN ต้องเป็นตัวเลข 6 หลัก");
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      await apiRequest(
        `/auth/users/${encodeURIComponent(selected.user_code)}/credentials`,
        {
          method: "POST",
          body: JSON.stringify({
            ...(password ? { password } : {}),
            ...(pin ? { pin } : {}),
          }),
        },
      );
      setSelected(null);
      setPassword("");
      setPin("");
      setMessage("บันทึกรหัสผ่านและ PIN แล้ว");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "บันทึกไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  }

  async function saveUser(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form) return;
    setSaving(true);
    setMessage("");
    try {
      const { user_code, password, ...details } = form;
      await apiRequest(
        user_code
          ? `/auth/users/${encodeURIComponent(user_code)}`
          : "/auth/users",
        {
          method: user_code ? "PATCH" : "POST",
          body: JSON.stringify(user_code ? details : { ...details, password }),
        },
      );
      setUsers(await apiRequest<Staff[]>("/auth/users"));
      setForm(null);
      setMessage(user_code ? "บันทึกข้อมูลผู้ใช้แล้ว" : "เพิ่มผู้ใช้แล้ว");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "บันทึกไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  }

  const filtered = users?.filter((user) =>
    `${user.full_name} ${user.email || ""} ${user.user_code} ${user.role_code}`
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  return (
    <main className="mx-auto min-h-screen max-w-6xl px-4 py-6 sm:px-6">
      <Link
        href="/backoffice"
        className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--text-secondary)]"
      >
        <ArrowLeft className="h-4 w-4" />
        หน้าแรก
      </Link>
      <header className="mt-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[var(--text-secondary)]">
            จัดการร้าน
          </p>
          <h1 className="mt-1 text-2xl font-bold">ผู้ใช้และสิทธิ์</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              aria-label="ค้นหาผู้ใช้"
              placeholder="ค้นหาผู้ใช้"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="h-10 w-64 max-w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] pl-9 pr-3 text-sm"
            />
          </div>
          <button
            type="button"
            className="dw-primary flex h-10 items-center gap-2 px-3 text-sm font-semibold"
            onClick={() => {
              setMessage("");
              setForm({
                full_name: "",
                email: "",
                role_code: "CASHIER",
                branch_scope:
                  role === "MANAGER"
                    ? branch || ""
                    : branches[0]?.branch_code || "",
                is_active: true,
                password: "",
              });
            }}
          >
            <Plus className="h-4 w-4" />
            เพิ่มผู้ใช้
          </button>
        </div>
      </header>
      {message && (
        <p
          className="mt-4 rounded-lg bg-[var(--bg-subtle)] p-3 text-sm"
          role="status"
        >
          {message}
        </p>
      )}
      <section className="dw-card mt-6 overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead className="bg-[var(--bg-subtle)] text-xs text-[var(--text-secondary)]">
            <tr>
              <th className="p-4">ผู้ใช้</th>
              <th className="p-4">บทบาท</th>
              <th className="p-4">สาขา</th>
              <th className="p-4">สถานะ</th>
              <th className="p-4">
                <span className="sr-only">จัดการผู้ใช้</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {filtered?.map((user) => (
              <tr
                key={user.user_code}
                className="border-t border-[var(--border-soft)]"
              >
                <td className="p-4">
                  <p className="font-semibold">{user.full_name}</p>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    {user.email || user.user_code}
                  </p>
                </td>
                <td className="p-4">{roleLabels[user.role_code] ?? "พนักงาน"}</td>
                <td className="p-4">{user.branch_scope}</td>
                <td className="p-4">{user.is_active ? "ใช้งาน" : "ปิดใช้งาน"}</td>
                <td className="p-4 text-right">
                  {canEdit(user) && (
                    <span className="inline-flex gap-2">
                      <button
                        type="button"
                        title="แก้ไขผู้ใช้"
                        aria-label={`แก้ไขผู้ใช้ ${user.full_name}`}
                        className="rounded-lg border border-[var(--border-soft)] p-2"
                        onClick={() => {
                          setMessage("");
                          setForm({
                            ...user,
                            email: user.email || "",
                            password: "",
                          });
                        }}
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        title="ตั้งรหัสผ่านและ PIN"
                        aria-label={`ตั้งรหัสผ่านและ PIN ${user.full_name}`}
                        className="rounded-lg border border-[var(--border-soft)] p-2"
                        onClick={() => {
                          setSelected(user);
                          setPassword("");
                          setPin("");
                          setMessage("");
                        }}
                      >
                        <KeyRound className="h-4 w-4" />
                      </button>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {users === null ? (
          <p className="p-5 text-sm text-[var(--text-secondary)]">
            กำลังโหลดรายชื่อ...
          </p>
        ) : (
          filtered?.length === 0 && (
            <p className="p-5 text-sm text-[var(--text-secondary)]">ไม่พบผู้ใช้</p>
          )
        )}
      </section>
      {form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4">
          <form
            onSubmit={saveUser}
            className="dw-card w-full max-w-md space-y-3 p-5"
          >
            <h2 className="text-lg font-bold">
              {form.user_code ? "แก้ไขผู้ใช้" : "เพิ่มผู้ใช้"}
            </h2>
            <label className="block text-sm font-semibold">
              ชื่อ
              <input
                required
                maxLength={150}
                value={form.full_name}
                onChange={(event) =>
                  setForm({ ...form, full_name: event.target.value })
                }
                className="mt-1 h-10 w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3"
              />
            </label>
            <label className="block text-sm font-semibold">
              อีเมล
              <input
                required
                type="email"
                maxLength={180}
                value={form.email}
                onChange={(event) =>
                  setForm({ ...form, email: event.target.value })
                }
                className="mt-1 h-10 w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3"
              />
            </label>
            <label className="block text-sm font-semibold">
              บทบาท
              <select
                disabled={form.user_code === session?.user.userCode}
                value={form.role_code}
                onChange={(event) => {
                  const newRole = event.target.value;
                  const requiresBranch = ["MANAGER", "CASHIER", "KITCHEN_PREP"].includes(newRole);
                  setForm({ ...form, role_code: newRole, branch_scope: requiresBranch && form.branch_scope === "ALL" ? branches[0]?.branch_code || "" : form.branch_scope });
                }}
                className="mt-1 h-10 w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3"
              >
                {(role === "MANAGER"
                  ? ["CASHIER", "KITCHEN_PREP"]
                  : role === "SUPER_ADMIN"
                    ? [
                        "OWNER",
                        "MANAGER",
                        "CASHIER",
                        "KITCHEN_PREP",
                        "SUPER_ADMIN",
                      ]
                    : ["OWNER", "MANAGER", "CASHIER", "KITCHEN_PREP"]
                ).map((item) => (
                  <option key={item} value={item}>
                    {roleLabels[item] ?? "พนักงาน"}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-semibold">
              สาขา
              <select
                required
                disabled={
                  role === "MANAGER" ||
                  form.user_code === session?.user.userCode
                }
                value={form.branch_scope}
                onChange={(event) =>
                  setForm({ ...form, branch_scope: event.target.value })
                }
                className="mt-1 h-10 w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3"
              >
                {role !== "MANAGER" && <option value="">เลือกสาขา</option>}
                {role !== "MANAGER" && ["OWNER", "SUPER_ADMIN"].includes(form.role_code) && <option value="ALL">ทุกสาขา</option>}
                {role === "MANAGER" && (
                  <option value={branch || ""}>{branch || "-"}</option>
                )}
                {(role === "MANAGER" ? [] : branches).map((item) => (
                    <option key={item.branch_code} value={item.branch_code}>
                      {item.branch_name || item.branch_code}
                    </option>
                ))}
              </select>
            </label>
            {!form.user_code && (
              <>
              <label className="block text-sm font-semibold">
                รหัสผ่านเริ่มต้น
                <input
                  required
                  minLength={8}
                  maxLength={72}
                  type="password"
                  autoComplete="new-password"
                  value={form.password}
                  onChange={(event) =>
                    setForm({ ...form, password: event.target.value })
                  }
                  className="mt-1 h-10 w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3"
                />
              </label>
              <p className="text-xs text-amber-800">PIN เริ่มต้นของบัญชีคือ 000000 ควรเปลี่ยนเป็น PIN เฉพาะบุคคลก่อนใช้งาน</p>
              </>
            )}
            {form.user_code &&
              role !== "MANAGER" &&
              form.user_code !== session?.user.userCode && (
                <label className="flex items-center gap-2 text-sm font-semibold">
                  <input
                    type="checkbox"
                    checked={form.is_active}
                    onChange={(event) =>
                      setForm({ ...form, is_active: event.target.checked })
                    }
                  />
                  บัญชีเปิดใช้งาน
                </label>
              )}
            {message && (
              <p role="alert" className="text-sm text-red-700">
                {message}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setForm(null);
                  setMessage("");
                }}
                className="rounded-lg border border-[var(--border-soft)] px-4 py-2 text-sm"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={saving}
                className="dw-primary px-4 py-2 text-sm font-semibold"
              >
                {saving ? "กำลังบันทึก..." : "บันทึก"}
              </button>
            </div>
          </form>
        </div>
      )}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={saveCredentials}
            className="dw-card w-full max-w-md space-y-4 p-5"
          >
            <div>
              <h2 className="text-lg font-bold">ตั้งรหัสผ่านและ PIN</h2>
              <p className="text-sm text-[var(--text-secondary)]">
                {selected.full_name} · {roleLabels[selected.role_code] ?? "พนักงาน"}
              </p>
            </div>
            <label className="block text-sm font-semibold">
              รหัสผ่านใหม่
              <input
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="mt-1 h-11 w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3"
              />
            </label>
            <label className="block text-sm font-semibold">
              PIN ใหม่
              <input
                type="password"
                inputMode="numeric"
                autoComplete="off"
                pattern="[0-9]{6}"
                maxLength={6}
                value={pin}
                onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 6))}
                className="mt-1 h-11 w-full rounded-lg border border-[var(--border-soft)] bg-[var(--bg-surface)] px-3"
              />
            </label>
            {message && (
              <p role="alert" className="text-sm text-red-700">
                {message}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="rounded-lg border border-[var(--border-soft)] px-4 py-2 text-sm"
                onClick={() => {
                  setSelected(null);
                  setPassword("");
                  setPin("");
                  setMessage("");
                }}
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={saving}
                className="dw-primary px-4 py-2 text-sm font-semibold"
              >
                {saving ? "กำลังบันทึก..." : "บันทึก"}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
