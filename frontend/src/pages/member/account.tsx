import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { api, errorMessage } from '../../lib/api';
import type { BankAccount } from '../../types';
import {
  Button,
  Card,
  CardHeader,
  CopyButton,
  FormField,
  KeyValue,
  LoadingSkeleton,
  PageHeader,
  StatusBadge,
  TextInput,
} from '../../components/ui';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { dateTime } from '../../lib/format';

interface Profile {
  id: string;
  memberCode: string;
  fullName: string;
  email: string;
  mobile: string;
  status: string;
  referralCode: string;
  referralLink: string;
  sponsor: { memberCode: string; fullName: string; status: string } | null;
  directReferrals: number;
  activePlans: number;
  createdAt: string;
  activatedAt: string | null;
}

export function MemberProfilePage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { reload } = useAuth();
  const [form, setForm] = useState<{ fullName: string; email: string; mobile: string } | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['my-profile'],
    queryFn: async () => {
      const response = await api.get<Profile>('/members/me/profile');
      setForm((current) => current ?? { fullName: response.data.fullName, email: response.data.email, mobile: response.data.mobile });
      return response.data;
    },
  });

  const mutation = useMutation({
    mutationFn: async () => (await api.patch('/members/me/profile', form)).data,
    onSuccess: () => {
      toast.success('Profile updated');
      void queryClient.invalidateQueries({ queryKey: ['my-profile'] });
      void reload();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  return (
    <div>
      <PageHeader title="My profile" description="Personal details and sponsor information" />
      <div className="grid gap-3 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Editable details" />
          <div className="card-body space-y-3">
            {isLoading || !form || !data ? (
              <LoadingSkeleton rows={4} />
            ) : (
              <>
                <div className="grid gap-3 md:grid-cols-2">
                  <FormField label="Full name" required>
                    <TextInput value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} />
                  </FormField>
                  <FormField label="Mobile" required>
                    <TextInput value={form.mobile} onChange={(event) => setForm({ ...form, mobile: event.target.value })} />
                  </FormField>
                  <FormField label="Email" required>
                    <TextInput value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
                  </FormField>
                  <FormField label="Member ID" hint="Member ID cannot be changed">
                    <TextInput value={data.memberCode} disabled />
                  </FormField>
                </div>
                <Button variant="primary" loading={mutation.isPending} onClick={() => mutation.mutate()}>
                  Save changes
                </Button>
              </>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Account" />
          <div className="card-body">
            {isLoading || !data ? (
              <LoadingSkeleton rows={5} />
            ) : (
              <>
                <KeyValue
                  items={[
                    { label: 'Status', value: <StatusBadge status={data.status} /> },
                    { label: 'Sponsor', value: data.sponsor ? `${data.sponsor.fullName} (${data.sponsor.memberCode})` : '—' },
                    { label: 'Direct referrals', value: data.directReferrals },
                    { label: 'Active plans', value: data.activePlans },
                    { label: 'Joined', value: dateTime(data.createdAt) },
                    { label: 'Activated', value: dateTime(data.activatedAt) },
                  ]}
                />
                <div className="mt-3">
                  <p className="text-[11px] text-slate-500">Referral link</p>
                  <code className="mt-1 block break-all rounded border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px]">
                    {data.referralLink}
                  </code>
                  <div className="mt-1">
                    <CopyButton value={data.referralLink} label="Copy link" />
                  </div>
                </div>
              </>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

export function MemberBankPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [form, setForm] = useState({
    accountHolderName: '',
    bankName: '',
    accountNumber: '',
    confirmAccountNumber: '',
    ifscCode: '',
    branchName: '',
    upiId: '',
  });
  const [error, setError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['bank-account'],
    queryFn: async () => (await api.get<{ data: BankAccount | null }>('/banking/me')).data,
  });

  useEffect(() => {
    if (data?.data) {
      setForm((current) => ({
        ...current,
        accountHolderName: current.accountHolderName || data.data!.accountHolderName,
        bankName: current.bankName || data.data!.bankName,
        ifscCode: current.ifscCode || data.data!.ifscCode,
        branchName: current.branchName || data.data!.branchName,
        upiId: current.upiId || data.data!.upiId || '',
      }));
    }
  }, [data]);

  const mutation = useMutation({
    mutationFn: async () => (await api.put('/banking/me', form)).data,
    onSuccess: () => {
      toast.success('Bank details saved. Verification is pending.');
      setForm({ ...form, accountNumber: '', confirmAccountNumber: '' });
      void queryClient.invalidateQueries({ queryKey: ['bank-account'] });
    },
    onError: (err) => setError(errorMessage(err)),
  });

  return (
    <div>
      <PageHeader title="Bank details" description="Payout account. Numbers are encrypted at rest." />
      <div className="grid gap-3 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Account details" />
          <div className="card-body space-y-3">
            <div className="grid gap-3 md:grid-cols-2">
              <FormField label="Account holder name" required>
                <TextInput value={form.accountHolderName} onChange={(event) => setForm({ ...form, accountHolderName: event.target.value })} />
              </FormField>
              <FormField label="Bank name" required>
                <TextInput value={form.bankName} onChange={(event) => setForm({ ...form, bankName: event.target.value })} />
              </FormField>
              <FormField label="Account number" required hint="6-20 digits">
                <TextInput
                  value={form.accountNumber}
                  onChange={(event) => setForm({ ...form, accountNumber: event.target.value.replace(/\D/g, '') })}
                  placeholder="Re-enter to change"
                />
              </FormField>
              <FormField label="Confirm account number" required>
                <TextInput
                  value={form.confirmAccountNumber}
                  onChange={(event) => setForm({ ...form, confirmAccountNumber: event.target.value.replace(/\D/g, '') })}
                />
              </FormField>
              <FormField label="IFSC code" required hint="Example: HDFC0001234">
                <TextInput
                  value={form.ifscCode}
                  onChange={(event) => setForm({ ...form, ifscCode: event.target.value.toUpperCase() })}
                />
              </FormField>
              <FormField label="Branch name">
                <TextInput value={form.branchName} onChange={(event) => setForm({ ...form, branchName: event.target.value })} />
              </FormField>
              <FormField label="UPI ID" hint="Example: name@upi or 9876543210@bank">
                <TextInput value={form.upiId} onChange={(event) => setForm({ ...form, upiId: event.target.value.trim() })} />
              </FormField>
            </div>
            {error ? <p className="text-[12px] text-red-600">{error}</p> : null}
            <Button
              variant="primary"
              loading={mutation.isPending}
              onClick={() => {
                setError(null);
                if (!form.upiId && (!form.accountNumber || !form.confirmAccountNumber)) {
                  setError('Enter a UPI ID or enter and confirm the account number');
                  return;
                }
                mutation.mutate();
              }}
            >
              Save payout details
            </Button>
          </div>
        </Card>

        <Card>
          <CardHeader title="Current account" />
          <div className="card-body">
            {isLoading ? (
              <LoadingSkeleton rows={4} />
            ) : data?.data ? (
              <KeyValue
                items={[
                  { label: 'Holder', value: data.data.accountHolderName },
                  { label: 'Bank', value: data.data.bankName },
                  { label: 'Account', value: data.data.maskedAccountNumber },
                  { label: 'IFSC', value: data.data.ifscCode },
                  { label: 'Branch', value: data.data.branchName || '—' },
                  { label: 'UPI ID', value: data.data.upiId || '—' },
                  { label: 'Verification', value: <StatusBadge status={data.data.verificationStatus} /> },
                  { label: 'Verified at', value: dateTime(data.data.verifiedAt) },
                ]}
              />
            ) : (
              <p className="text-[12px] text-slate-500">No payout details saved yet.</p>
            )}
            {data?.data?.rejectionReason ? (
              <p className="mt-2 rounded border border-red-200 bg-red-50 px-2 py-1.5 text-[11px] text-red-700">
                Rejected: {data.data.rejectionReason}
              </p>
            ) : null}
            <p className="mt-2 flex items-start gap-1 text-[11px] text-slate-500">
              <ShieldCheck className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600" />
              Bank details are encrypted with AES-256-GCM. Only authorized payment administrators can reveal them, and each reveal is audited.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}

export function MemberPasswordPage() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async () => (await api.post('/auth/change-password', form)).data,
    onSuccess: async () => {
      toast.success('Password changed. Please sign in again.');
      await logout();
      navigate('/login', { replace: true });
    },
    onError: (err) => setError(errorMessage(err)),
  });

  return (
    <div>
      <PageHeader title="Change password" description="All refresh tokens are revoked after a password change" />
      <Card className="max-w-lg">
        <div className="card-body space-y-3">
          <FormField label="Current password" required>
            <TextInput
              type="password"
              value={form.currentPassword}
              onChange={(event) => setForm({ ...form, currentPassword: event.target.value })}
            />
          </FormField>
          <FormField label="New password" required hint="8-72 characters with a letter and a number">
            <TextInput
              type="password"
              value={form.newPassword}
              onChange={(event) => setForm({ ...form, newPassword: event.target.value })}
            />
          </FormField>
          <FormField label="Confirm new password" required>
            <TextInput
              type="password"
              value={form.confirmPassword}
              onChange={(event) => setForm({ ...form, confirmPassword: event.target.value })}
            />
          </FormField>
          {error ? <p className="text-[12px] text-red-600">{error}</p> : null}
          <Button
            variant="primary"
            loading={mutation.isPending}
            onClick={() => {
              setError(null);
              if (form.newPassword !== form.confirmPassword) {
                setError('New password and confirmation do not match');
                return;
              }
              mutation.mutate();
            }}
          >
            Update password
          </Button>
        </div>
      </Card>
    </div>
  );
}
