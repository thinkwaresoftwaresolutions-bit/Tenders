"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  Lock,
  Mail,
  ArrowRight,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  Database,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";

export default function LoginPage() {
  const { login, resetPassword, userProfile, loading, authError, isLocalMode } =
    useAuth();
  const toast = useToast();
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [mode, setMode] = useState("login"); // 'login' | 'forgot'
  const [resetSent, setResetSent] = useState(false);
  const [formError, setFormError] = useState("");

  useEffect(() => {
    if (!loading && userProfile) {
      router.replace("/tender");
    }
  }, [loading, userProfile, router]);

  const performLogin = async (loginEmail, loginPassword) => {
    setFormError("");
    setSubmitting(true);
    try {
      await login(loginEmail, loginPassword);
      toast.success("Signed in successfully.");
      router.replace("/tender");
    } catch (err) {
      setFormError(err?.message || "Invalid email or password.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setFormError("Please enter both email and password.");
      return;
    }
    await performLogin(email, password);
  };

  const handleReset = async (e) => {
    e.preventDefault();
    setFormError("");
    if (!email.trim()) {
      setFormError("Please enter your registered email address.");
      return;
    }

    setSubmitting(true);
    try {
      await resetPassword(email);
      setResetSent(true);
      toast.success(
        isLocalMode
          ? "Local demo password is Password@123."
          : "Password reset link sent to your email."
      );
    } catch (err) {
      setFormError(err?.message || "Could not send password reset email.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="flex items-center justify-center gap-2.5 mb-4">
          <div className="h-10 w-10 rounded-xl bg-[#063b2b] text-white flex items-center justify-center font-bold text-base shadow-sm">
            TF
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">TenderFlow</h1>
            <p className="text-xs text-slate-500">Tender Management System</p>
          </div>
        </div>
      </div>

      <div className="sm:mx-auto sm:w-full sm:max-w-md space-y-4">
        {isLocalMode ? (
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-xs text-emerald-950 space-y-2.5">
            <div className="flex items-start gap-2.5">
              <Database className="h-4 w-4 text-[#0b6e4f] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[#063b2b]">
                  Local Database Mode (Testing)
                </p>
                <p className="text-emerald-800 mt-0.5 leading-relaxed">
                  Running on browser local database with sample data. Add{" "}
                  <code className="bg-emerald-100 px-1 py-0.5 rounded font-mono">.env.local</code>{" "}
                  later to switch to live Firebase.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => performLogin("kumarikhushbu35145@gmail.com", "khushbu35145")}
                className="px-2.5 py-1.5 bg-[#063b2b] hover:bg-[#0b5a41] text-white font-medium rounded-lg text-[11px] transition-colors"
              >
                Login Admin
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => performLogin("manager@tenderflow.local", "Password@123")}
                className="px-2.5 py-1.5 bg-white hover:bg-emerald-100 text-[#063b2b] border border-emerald-200 font-medium rounded-lg text-[11px] transition-colors"
              >
                Login Manager
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => performLogin("employee@tenderflow.local", "Password@123")}
                className="px-2.5 py-1.5 bg-white hover:bg-emerald-100 text-[#063b2b] border border-emerald-200 font-medium rounded-lg text-[11px] transition-colors"
              >
                Login Employee
              </button>
            </div>
          </div>
        ) : (
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 text-xs text-emerald-950 flex items-center justify-between gap-3">
            <div className="flex items-start gap-2 min-w-0">
              <Database className="h-4 w-4 text-[#0b6e4f] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-[#063b2b]">
                  Firebase Firestore Connected (yes-security-tenders)
                </p>
                <p className="text-emerald-800 mt-0.5">
                  Admin auto-setup ready: <span className="font-mono font-semibold">kumarikhushbu35145@gmail.com</span>
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={() => performLogin("kumarikhushbu35145@gmail.com", "khushbu35145")}
              className="px-3 py-1.5 bg-[#063b2b] hover:bg-[#0b5a41] text-white font-semibold rounded-lg text-[11px] shrink-0 transition-colors"
            >
              Quick Admin Login
            </button>
          </div>
        )}

        <div className="bg-white py-7 px-6 shadow-sm rounded-xl border border-slate-200">
          {mode === "login" ? (
            <>
              <div className="mb-5">
                <h2 className="text-lg font-semibold text-slate-900">
                  Sign in to your account
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Manage tender lifecycle, billing cycles, and EMD tracking.
                </p>
              </div>

              {(formError || authError) && (
                <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 flex items-start gap-2 text-xs text-rose-800">
                  <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{formError || authError}</span>
                </div>
              )}

              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="kumarikhushbu35145@gmail.com"
                      className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f] focus:ring-2 focus:ring-[#0b6e4f]/15"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-slate-700">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setMode("forgot");
                        setFormError("");
                        setResetSent(false);
                      }}
                      className="text-xs font-medium text-[#0b6e4f] hover:text-[#063b2b]"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f] focus:ring-2 focus:ring-[#0b6e4f]/15"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-[#063b2b] hover:bg-[#0b5a41] text-white text-sm font-medium rounded-lg shadow-xs disabled:opacity-50 transition-colors"
                >
                  {submitting ? "Signing in..." : "Login"}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            </>
          ) : (
            <>
              <div className="mb-5">
                <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
                  <KeyRound className="h-5 w-5 text-[#0b6e4f]" />
                  Reset Password
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Enter your email address and we will send a password reset link.
                </p>
              </div>

              {formError && (
                <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {formError}
                </div>
              )}

              {resetSent ? (
                <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">
                      {isLocalMode ? "Local Testing Info" : "Reset email sent"}
                    </p>
                    <p className="mt-1">
                      {isLocalMode
                        ? "Default password for local demo accounts is Password@123."
                        : `Check your inbox at ${email} for instructions.`}
                    </p>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleReset} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Registered Email
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@company.com"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f] focus:ring-2 focus:ring-[#0b6e4f]/15"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 bg-[#063b2b] hover:bg-[#0b5a41] text-white text-sm font-medium rounded-lg disabled:opacity-50"
                  >
                    {submitting ? "Sending..." : "Send Reset Link"}
                  </button>
                </form>
              )}

              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setFormError("");
                }}
                className="mt-4 w-full text-center text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Back to Login
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
