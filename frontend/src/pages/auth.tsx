import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  AlertCircle,
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { api, errorMessage } from '../lib/api';
import { Button, FormField, PasswordInput, TextInput } from '../components/ui';

function AuthFrame({
  children,
  title,
  subtitle,
  footer,
}: {
  children: React.ReactNode;
  title: string;
  subtitle: string;
  footer?: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-slate-50 lg:grid lg:grid-cols-[1.05fr_1fr]">
      {/* Brand / marketing panel */}
      <aside className="relative hidden overflow-hidden bg-white lg:flex lg:justify-center lg:items-center lg:p-0">
        <img
          src="/sana-bg.jpeg"
          alt="Sana EIC background"
          className="h-full w-full object-cover"
        />
      </aside>

      {/* Form panel */}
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

          {footer ? <div className="mt-5 text-center text-[12px] text-slate-600">{footer}</div> : null}

          <p className="mt-6 flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
            <BadgeCheck className="h-3.5 w-3.5 text-emerald-500" />
            Secure sign-in · Encrypted at rest
          </p>
        </div>
      </main>
    </div>
  );
}

const loginSchema = z.object({
  identifier: z.string().min(3, 'Enter your email, mobile or member ID'),
  password: z.string().min(1, 'Password is required'),
});
type LoginValues = z.infer<typeof loginSchema>;

export function LoginPage() {
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({ resolver: zodResolver(loginSchema) });

  useEffect(() => {
    if (user) navigate(user.role === 'SUPER_ADMIN' ? '/admin' : '/app', { replace: true });
  }, [user, navigate]);

  const onSubmit = async (values: LoginValues) => {
    setServerError(null);
    try {
      const loggedIn = await login(values.identifier, values.password);
      navigate(loggedIn.role === 'SUPER_ADMIN' ? '/admin' : '/app', { replace: true });
    } catch (error) {
      setServerError(errorMessage(error));
    }
  };

  return (
    <AuthFrame
      title="Welcome back"
      subtitle="Sign in to your administrator or member account."
      footer={
        <>
          New member?{' '}
          <Link to="/register" className="font-semibold text-brand-700 hover:underline">
            Create an account
          </Link>
        </>
      }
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
        <FormField label="Password" error={errors.password?.message} required>
          <PasswordInput
            autoComplete="current-password"
            placeholder="••••••••"
            error={Boolean(errors.password)}
            {...register('password')}
          />
        </FormField>
        <div className="-mt-1 flex justify-end">
          <Link to="/forgot-password" className="text-[12px] font-medium text-brand-700 hover:underline">
            Forgot password?
          </Link>
        </div>
        {serverError ? (
          <div className="flex items-start gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-[12px] text-red-700">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{serverError}</span>
          </div>
        ) : null}
        <Button type="submit" variant="primary" className="w-full" loading={isSubmitting}>
          Sign in <ArrowRight className="h-3.5 w-3.5" />
        </Button>
      </form>
    </AuthFrame>
  );
}

const registerSchema = z
  .object({
    fullName: z.string().min(3, 'Full name must be at least 3 characters'),
    mobile: z.string().regex(/^[0-9+]{7,20}$/, 'Enter a valid mobile number'),
    email: z.string().email('Enter a valid email address'),
    // Optional: only validated when the member actually types a code.
    sponsorCode: z
      .string()
      .trim()
      .refine(
        (value) => value.length === 0 || (value.length >= 4 && value.length <= 20),
        'Enter a valid Sponsor ID',
      ),
    password: z
      .string()
      .regex(/^(?=.*[A-Za-z])(?=.*\d).{8,72}$/, 'At least 8 characters with a letter and a number'),
    confirmPassword: z.string(),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });
type RegisterValues = z.infer<typeof registerSchema>;

export function RegisterPage() {
  const { register: registerUser, user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [sponsor, setSponsor] = useState<{ fullName: string; memberCode: string; status: string } | null>(null);
  const [sponsorError, setSponsorError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting, touchedFields, submitCount },
  } = useForm<RegisterValues>({
    // Show validation errors only after the member interacts with a field or
    // submits the form — never as soon as the registration page opens.
    mode: 'onTouched',
    resolver: zodResolver(registerSchema),
    defaultValues: { sponsorCode: (params.get('ref') ?? '').toUpperCase() },
  });

  const sponsorCode = watch('sponsorCode');
  const sponsorTouched = Boolean(touchedFields.sponsorCode) || submitCount > 0;
  const sponsorErrorText =
    errors.sponsorCode?.message ?? (sponsorTouched ? sponsorError ?? undefined : undefined);

  useEffect(() => {
    if (user) navigate(user.role === 'SUPER_ADMIN' ? '/admin' : '/app', { replace: true });
  }, [user, navigate]);

  useEffect(() => {
    if (!sponsorCode || sponsorCode.length < 4) {
      setSponsor(null);
      setSponsorError(null);
      return;
    }
    const timer = window.setTimeout(async () => {
      setChecking(true);
      try {
        const response = await api.get('/auth/sponsor-lookup', { params: { code: sponsorCode } });
        setSponsor(response.data);
        setSponsorError(null);
      } catch (error) {
        setSponsor(null);
        setSponsorError(errorMessage(error));
      } finally {
        setChecking(false);
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [sponsorCode]);

  const onSubmit = async (values: RegisterValues) => {
    setServerError(null);
    try {
      const created = await registerUser(values);
      navigate(created.role === 'SUPER_ADMIN' ? '/admin' : '/app', { replace: true });
    } catch (error) {
      setServerError(errorMessage(error));
    }
  };

  return (
    <AuthFrame
      title="Create your account"
      subtitle="Registration creates an inactive account. Activate a plan with an E-PIN to join a matrix."
      footer={
        <>
          Already registered?{' '}
          <Link to="/login" className="font-semibold text-brand-700 hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <form className="space-y-4" onSubmit={handleSubmit(onSubmit)}>
        <FormField
          label="Sponsor ID or Referral Code (Optional)"
          error={sponsorErrorText}
          hint="Leave empty if you do not have a sponsor."
        >
          <TextInput
            placeholder="Enter Sponsor ID if available"
            error={Boolean(sponsorErrorText)}
            {...register('sponsorCode')}
            onChange={(event) => {
              setValue('sponsorCode', event.target.value.toUpperCase());
            }}
          />
          {checking ? (
            <p className="help flex items-center gap-1">
              <Loader2 className="h-3 w-3 animate-spin" /> Checking sponsor…
            </p>
          ) : sponsor ? (
            <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-emerald-700">
              <CheckCircle2 className="h-3 w-3" /> {sponsor.fullName} ({sponsor.memberCode})
            </p>
          ) : null}
        </FormField>
        <FormField label="Full name" error={errors.fullName?.message} required>
          <TextInput placeholder="Your full name" error={Boolean(errors.fullName)} {...register('fullName')} />
        </FormField>
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Mobile" error={errors.mobile?.message} required>
            <TextInput placeholder="9876543210" error={Boolean(errors.mobile)} {...register('mobile')} />
          </FormField>
          <FormField label="Email" error={errors.email?.message} required>
            <TextInput type="email" placeholder="you@example.com" error={Boolean(errors.email)} {...register('email')} />
          </FormField>
        </div>
        <FormField label="Password" error={errors.password?.message} required hint="8+ characters with a letter and a number">
          <PasswordInput autoComplete="new-password" error={Boolean(errors.password)} {...register('password')} />
        </FormField>
        <FormField label="Confirm password" error={errors.confirmPassword?.message} required>
          <PasswordInput autoComplete="new-password" error={Boolean(errors.confirmPassword)} {...register('confirmPassword')} />
        </FormField>
        {serverError ? (
          <div className="flex items-start gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-[12px] text-red-700">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{serverError}</span>
          </div>
        ) : null}
        <Button type="submit" variant="primary" className="w-full" loading={isSubmitting}>
          Create account <ArrowRight className="h-3.5 w-3.5" />
        </Button>
      </form>
    </AuthFrame>
  );
}
