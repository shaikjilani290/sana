import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  KeyRound,
  MailCheck,
  ShieldCheck,
} from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { Button, FormField, PasswordInput, TextInput } from '../components/ui';

function AuthShell({
  children,
  title,
  subtitle,
}: {
  children: React.ReactNode;
  title: string;
  subtitle: string;
}) {
  return (
    <div className="min-h-screen bg-slate-50 lg:grid lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-gradient-to-br from-brand-900 via-brand-800 to-slate-900 lg:flex lg:flex-col lg:justify-between lg:p-10">
        <div className="app-grid absolute inset-0 opacity-40" />
        <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-brand-500/20 blur-3xl" />
        <div className="absolute -bottom-28 -left-16 h-72 w-72 rounded-full bg-sky-500/10 blur-3xl" />
        <div className="relative flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-[15px] font-bold text-white ring-1 ring-white/25 backdrop-blur">
            S
          </span>
          <div>
            <p className="text-[15px] font-semibold tracking-tight text-white">Sana EIC</p>
            <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-brand-200/80">Management Platform</p>
          </div>
        </div>
        <div className="relative max-w-md">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-medium text-brand-100 backdrop-blur">
            <ShieldCheck className="h-3 w-3" /> Account security
          </span>
          <h2 className="mt-5 text-[30px] font-semibold leading-tight tracking-tight text-white">
            Get back into your account, safely.
          </h2>
          <p className="mt-3 text-[13px] leading-relaxed text-brand-100/80">
            Reset links are single-use, expire quickly, and sign you out of every device once your password changes.
          </p>
        </div>
        <div className="relative flex items-center gap-2 text-[11px] text-brand-100/60">
          <BadgeCheck className="h-3.5 w-3.5 text-emerald-300" />
          Encrypted at rest · All amounts in INR
        </div>
      </aside>

      <main className="flex min-h-screen items-center justify-center px-5 py-10 sm:px-8">
        <div className="w-full max-w-[400px]">
          <div className="mb-7 flex items-center gap-2.5 lg:hidden">
            <span className="brand-mark">S</span>
            <div>
              <p className="text-[14px] font-semibold tracking-tight text-slate-900">Sana EIC</p>
              <p className="text-[10px] font-medium uppercase tracking-wider text-slate-400">Management Platform</p>
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-pop sm:p-7">
            <h1 className="text-[20px] font-semibold tracking-tight text-slate-900">{title}</h1>
            <p className="mt-1 text-[12px] leading-relaxed text-slate-500">{subtitle}</p>
            <div className="mt-6">{children}</div>
          </div>
          <p className="mt-6 flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            Secure account recovery
          </p>
        </div>
      </main>
    </div>
  );
}

const forgotSchema = z.object({
  identifier: z.string().min(3, 'Enter your email, mobile or member ID'),
});
type ForgotValues = z.infer<typeof forgotSchema>;

export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotValues>({ resolver: zodResolver(forgotSchema) });

  const onSubmit = async (values: ForgotValues) => {
    setServerError(null);
    try {
      await api.post('/auth/forgot-password', { identifier: values.identifier });
      setSent(true);
    } catch (error) {
      setServerError(errorMessage(error));
    }
  };

  if (sent) {
    return (
      <AuthShell title="Check your inbox" subtitle="If an account matches, a password reset link is on its way.">
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-3 text-[12px] text-emerald-800">
            <MailCheck className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              We&apos;ve sent a reset link if the details belong to a registered account. The link expires soon and
              can be used once.
            </p>
          </div>
          <p className="text-[12px] text-slate-500">
            Didn&apos;t get it? Check spam, or try again in a minute. For security we don&apos;t reveal whether an
            account exists.
          </p>
          <Link to="/login" className="btn-secondary w-full justify-center">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to sign in
          </Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Forgot password?"
      subtitle="Enter your email, mobile number or member ID and we'll email you a reset link."
    >
      <form className="space-y-4" onSubmit={handleSubmit(onSubmit)}>
        <FormField label="Email, mobile or member ID" error={errors.identifier?.message} required>
          <TextInput
            autoComplete="username"
            placeholder="admin@sana-eic.local"
            error={Boolean(errors.identifier)}
            {...register('identifier')}
          />
        </FormField>
        {serverError ? (
          <div className="flex items-start gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-[12px] text-red-700">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{serverError}</span>
          </div>
        ) : null}
        <Button type="submit" variant="primary" className="w-full" loading={isSubmitting}>
          Send reset link <ArrowRight className="h-3.5 w-3.5" />
        </Button>
        <Link to="/login" className="flex items-center justify-center gap-1 text-[12px] font-medium text-slate-500 hover:text-slate-800">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to sign in
        </Link>
      </form>
    </AuthShell>
  );
}

const resetSchema = z
  .object({
    newPassword: z
      .string()
      .regex(/^(?=.*[A-Za-z])(?=.*\d).{8,72}$/, 'At least 8 characters with a letter and a number'),
    confirmPassword: z.string(),
  })
  .refine((values) => values.newPassword === values.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });
type ResetValues = z.infer<typeof resetSchema>;

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') ?? '';
  const [serverError, setServerError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetValues>({ resolver: zodResolver(resetSchema) });

  useEffect(() => {
    if (done) {
      const timer = window.setTimeout(() => navigate('/login', { replace: true }), 2200);
      return () => window.clearTimeout(timer);
    }
  }, [done, navigate]);

  const onSubmit = async (values: ResetValues) => {
    setServerError(null);
    try {
      await api.post('/auth/reset-password', {
        token,
        newPassword: values.newPassword,
        confirmPassword: values.confirmPassword,
      });
      setDone(true);
    } catch (error) {
      setServerError(errorMessage(error));
    }
  };

  if (!token) {
    return (
      <AuthShell title="Invalid reset link" subtitle="This link is missing its token.">
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3 py-3 text-[12px] text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>This password reset link is invalid. Request a new link from the sign-in page.</p>
          </div>
          <Link to="/forgot-password" className="btn-primary w-full justify-center">
            Request a new link <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </AuthShell>
    );
  }

  if (done) {
    return (
      <AuthShell title="Password updated" subtitle="Your new password is ready to use.">
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-3 text-[12px] text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <p>Your password has been changed and you were signed out of all devices. Redirecting to sign in…</p>
          </div>
          <Link to="/login" className="btn-secondary w-full justify-center">
            Continue to sign in <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Choose a new password" subtitle="Set a strong password you haven't used before.">
      <form className="space-y-4" onSubmit={handleSubmit(onSubmit)}>
        <FormField label="New password" error={errors.newPassword?.message} required hint="8+ characters with a letter and a number">
          <PasswordInput autoComplete="new-password" placeholder="••••••••" error={Boolean(errors.newPassword)} {...register('newPassword')} />
        </FormField>
        <FormField label="Confirm new password" error={errors.confirmPassword?.message} required>
          <PasswordInput
            autoComplete="new-password"
            placeholder="••••••••"
            error={Boolean(errors.confirmPassword)}
            {...register('confirmPassword')}
          />
        </FormField>
        {serverError ? (
          <div className="flex items-start gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-[12px] text-red-700">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{serverError}</span>
          </div>
        ) : null}
        <Button type="submit" variant="primary" className="w-full" loading={isSubmitting}>
          <KeyRound className="h-3.5 w-3.5" /> Update password
        </Button>
        <Link to="/login" className="flex items-center justify-center gap-1 text-[12px] font-medium text-slate-500 hover:text-slate-800">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to sign in
        </Link>
      </form>
    </AuthShell>
  );
}
