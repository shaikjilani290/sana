import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertCircle, ArrowRight, CheckCircle2, Loader2 } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { api, errorMessage } from '../lib/api';
import { Button, FormField, TextInput } from '../components/ui';

function AuthFrame({ children, title, subtitle }: { children: React.ReactNode; title: string; subtitle: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-5 flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-md bg-brand-600 text-[13px] font-bold text-white">
            MX
          </span>
          <div>
            <p className="text-sm font-semibold text-slate-900">Sana EIC</p>
            <p className="text-[11px] text-slate-500">Dynamic matrix management platform</p>
          </div>
        </div>
        <div className="card p-5">
          <h1 className="text-base font-semibold text-slate-900">{title}</h1>
          <p className="mt-0.5 text-[12px] text-slate-500">{subtitle}</p>
          <div className="mt-4">{children}</div>
        </div>
        <p className="mt-3 text-center text-[11px] text-slate-400">
          Financial records are stored in MySQL. All amounts are in INR.
        </p>
      </div>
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
    <AuthFrame title="Sign in" subtitle="Use your administrator or member credentials.">
      <form className="space-y-3" onSubmit={handleSubmit(onSubmit)}>
        <FormField label="Email, mobile or member ID" error={errors.identifier?.message} required>
          <TextInput
            autoComplete="username"
            placeholder="admin@sana-eic.local"
            error={Boolean(errors.identifier)}
            {...register('identifier')}
          />
        </FormField>
        <FormField label="Password" error={errors.password?.message} required>
          <TextInput
            type="password"
            autoComplete="current-password"
            placeholder="••••••••"
            error={Boolean(errors.password)}
            {...register('password')}
          />
        </FormField>
        {serverError ? (
          <div className="flex items-start gap-1.5 rounded border border-red-200 bg-red-50 px-2 py-1.5 text-[12px] text-red-700">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{serverError}</span>
          </div>
        ) : null}
        <Button type="submit" variant="primary" className="w-full" loading={isSubmitting}>
          Sign in <ArrowRight className="h-3.5 w-3.5" />
        </Button>
      </form>
      <div className="mt-4 border-t border-slate-100 pt-3 text-[12px] text-slate-600">
        New member?{' '}
        <Link to="/register" className="font-medium text-brand-700 hover:underline">
          Create an account
        </Link>
      </div>
      <div className="mt-3 rounded border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px] text-slate-500">
        <p className="font-medium text-slate-600">Development credentials</p>
        <p>Admin: admin@sana-eic.local / Admin@12345</p>
        <p>Member: demo1@sana-eic.local / Member@12345</p>
      </div>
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
      title="Create member account"
      subtitle="Registration creates an inactive account. Activate a plan with an E-PIN to join a matrix."
    >
      <form className="space-y-3" onSubmit={handleSubmit(onSubmit)}>
        <FormField
          label="Sponsor ID or Referral Code (Optional)"
          error={sponsorErrorText}
          hint="Leave this field empty if you do not have a sponsor."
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
            <p className="mt-1 flex items-center gap-1 text-[11px] text-emerald-700">
              <CheckCircle2 className="h-3 w-3" /> {sponsor.fullName} ({sponsor.memberCode})
            </p>
          ) : null}
        </FormField>
        <FormField label="Full name" error={errors.fullName?.message} required>
          <TextInput placeholder="Your full name" error={Boolean(errors.fullName)} {...register('fullName')} />
        </FormField>
        <div className="grid grid-cols-2 gap-2">
          <FormField label="Mobile" error={errors.mobile?.message} required>
            <TextInput placeholder="9876543210" error={Boolean(errors.mobile)} {...register('mobile')} />
          </FormField>
          <FormField label="Email" error={errors.email?.message} required>
            <TextInput type="email" placeholder="you@example.com" error={Boolean(errors.email)} {...register('email')} />
          </FormField>
        </div>
        <FormField label="Password" error={errors.password?.message} required hint="8+ characters with a letter and a number">
          <TextInput type="password" error={Boolean(errors.password)} {...register('password')} />
        </FormField>
        <FormField label="Confirm password" error={errors.confirmPassword?.message} required>
          <TextInput type="password" error={Boolean(errors.confirmPassword)} {...register('confirmPassword')} />
        </FormField>
        {serverError ? (
          <div className="flex items-start gap-1.5 rounded border border-red-200 bg-red-50 px-2 py-1.5 text-[12px] text-red-700">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{serverError}</span>
          </div>
        ) : null}
        <Button type="submit" variant="primary" className="w-full" loading={isSubmitting}>
          Create account
        </Button>
      </form>
      <div className="mt-4 border-t border-slate-100 pt-3 text-[12px] text-slate-600">
        Already registered?{' '}
        <Link to="/login" className="font-medium text-brand-700 hover:underline">
          Sign in
        </Link>
      </div>
    </AuthFrame>
  );
}
