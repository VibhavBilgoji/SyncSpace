"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Banner } from "@/components/ui/Banner";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { WakeNotice, useSlowSince } from "@/components/wake/WakeNotice";
import { api, isApiError } from "@/lib/api";
import { WAKE_ATTEMPTS, WAKE_WAIT_MS, isServerNotAnswering } from "@/lib/api/http";
import { useSession } from "@/lib/session";
import { AuthCard } from "./AuthCard";
import { GithubButton } from "./GithubButton";

export { WAKE_ATTEMPTS, WAKE_WAIT_MS };

/** What each `?github_error=` code from the GitHub callback means for the person. */
export const GITHUB_ERRORS: Record<string, string> = {
  denied: "GitHub sign-in was cancelled.",
  state: "The GitHub sign-in expired or was not started on this page. Please try again.",
  failed: "Could not sign in with GitHub. Try again in a moment.",
  no_email:
    "Your GitHub account has no verified email address. Verify one on GitHub, or create an account with your email.",
  conflict: "This GitHub account, or the SyncSpace account, is already linked to another one.",
};

export function LoginForm() {
  const router = useRouter();
  const githubError = useSearchParams().get("github_error");
  const { signedIn } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [waking, setWaking] = useState<number | null>(null);
  const slow = useSlowSince();
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const valid = email.trim() !== "" && password !== "";

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!valid || loading) return;
    setLoading(true);
    setError(null);
    const started = Date.now();
    for (let attempt = 1; ; attempt += 1) {
      try {
        const user = await api.auth.login({ email: email.trim(), password });
        signedIn(user);
        router.replace("/w");
        return;
      } catch (e) {
        if (!mounted.current) return;
        if (isServerNotAnswering(e) && attempt < WAKE_ATTEMPTS) {
          setWaking(started);
          await new Promise((resolve) => setTimeout(resolve, WAKE_WAIT_MS));
          if (!mounted.current) return;
          continue;
        }
        setWaking(null);
        setError(
          isApiError(e) && e.status === 401
            ? "Invalid email or password."
            : isApiError(e) && e.status === 429
              ? "Too many attempts. Try again in a moment."
              : isServerNotAnswering(e)
                ? "Could not sign in. The server did not answer; it may still be waking up. Wait a minute and try again."
                : "Could not sign in. Check your connection and try again.",
        );
        setLoading(false);
        return;
      }
    }
  }

  return (
    <AuthCard
      title="Sign in"
      subtitle="Welcome back to SyncSpace."
      footer={
        <>
          New here?{" "}
          <Link href="/register" className="text-indigo hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        {githubError !== null && (
          <Banner tone="danger" title="GitHub sign-in failed">
            {GITHUB_ERRORS[githubError] ?? GITHUB_ERRORS.failed}
          </Banner>
        )}
        <GithubButton />
        <Input
          label="Email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Input
          label="Password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {loading && !error && (waking ?? slow) !== null && (
          <WakeNotice since={(waking ?? slow) as number} />
        )}
        {error && (
          <Banner tone="danger" title="Sign-in failed">
            {error}
          </Banner>
        )}
        <Button type="submit" disabled={!valid} loading={loading}>
          Sign in
        </Button>
      </form>
    </AuthCard>
  );
}
