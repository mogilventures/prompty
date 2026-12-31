import { useState } from "react";
import { Helmet } from "react-helmet-async";
import { useLocation, Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAuthActions } from "@convex-dev/auth/react";
import { useAuth } from "@/hooks/useAuth";
import { ArrowLeft, Mail, KeyRound, Gamepad2 } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { PixelDecoration } from "@/components/landing/PixelDecoration";
import { PromptyWordmark } from "@/components/brand/PromptyWordmark";
import { hasCreateRoomIntent } from "@/lib/postLogin";

interface LoginLocationState {
  guestHostPrompt?: boolean;
  soloLimitReached?: boolean;
}

const Login = () => {
  const location = useLocation();
  const { signIn } = useAuthActions();
  const { user } = useAuth();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reduceMotion = useReducedMotion();

  const canonical =
    typeof window !== "undefined"
      ? `${window.location.origin}/login`
      : "/login";

  const locationState = location.state as LoginLocationState | null;
  const isCreatingRoom = hasCreateRoomIntent(location.state);
  const isSoloLimitReached = Boolean(locationState?.soloLimitReached);
  const showGuestHostPrompt =
    isSoloLimitReached ||
    Boolean(locationState?.guestHostPrompt) ||
    user?.isAnonymous === true;

  const handleSendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append("email", email);
      await signIn("resend-otp", formData);
      setStep("code");
    } catch {
      setError("Failed to send code. Please check your email and try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append("email", email);
      formData.append("code", code);
      await signIn("resend-otp", formData);
    } catch {
      setError("Invalid or expired code. Please try again.");
      setLoading(false);
    }
  };

  const handleBack = () => {
    setStep("email");
    setCode("");
    setError(null);
  };

  const cardVariants = {
    hidden: reduceMotion ? {} : { opacity: 0, y: 12, scale: 0.97 },
    visible: reduceMotion ? {} : { opacity: 1, y: 0, scale: 1 },
  };

  return (
    <>
      <Helmet>
        <title>Login | Prompty</title>
        <meta
          name="description"
          content="Login to Prompty to create and join rooms for collaborative AI image fun. Secure sign-in with OTP email verification."
        />
        <link rel="canonical" href={canonical} />
      </Helmet>

      <div className="min-h-dvh flex flex-col bg-background">
        <header className="safe-top sticky top-0 z-50 w-full border-b border-border/80 bg-background/85 backdrop-blur-md">
          <div className="container mx-auto flex h-14 items-center justify-between px-4">
            <Link
              to="/"
              className="inline-flex min-h-11 items-center rounded-lg text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              aria-label="Prompty home"
            >
              <PromptyWordmark className="h-3.5 sm:h-[1.05rem]" />
            </Link>
            <Button asChild variant="ghost" size="sm">
              <Link to="/">
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back to Home
              </Link>
            </Button>
          </div>
        </header>

        <main className="relative flex-1 flex items-center justify-center overflow-x-clip px-4 py-10">
          <PixelDecoration
            shape="star"
            size="md"
            color="primary"
            floatSpeed="slow"
            className="hidden lg:block absolute top-16 left-[15%] opacity-60"
            delay={0.05}
          />
          <PixelDecoration
            shape="diamond"
            size="sm"
            color="highlight"
            floatSpeed="medium"
            className="hidden lg:block absolute top-36 right-[20%] opacity-50"
            delay={0.1}
          />
          <PixelDecoration
            shape="cross"
            size="sm"
            color="muted"
            floatSpeed="slow"
            className="hidden lg:block absolute bottom-24 left-[12%] opacity-40"
            delay={0.15}
          />

          <div className="w-full max-w-md">
            <section aria-labelledby="login-title">
              <motion.div
                className="flex flex-col gap-6"
                initial="hidden"
                animate="visible"
                variants={cardVariants}
                transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
              >
                <Card className="relative">
                  <CardHeader className="text-center">
                    <div className="mx-auto mb-4 w-16 h-16 bg-primary/15 rounded-full flex items-center justify-center">
                      <Gamepad2 className="w-8 h-8 text-primary" aria-hidden="true" />
                    </div>
                    <h1 id="login-title" className="font-display text-2xl leading-tight">
                      Sign in or create account
                    </h1>
                    <CardDescription className="text-sm">
                      {step === "email"
                        ? "Enter your email to get a 6-digit login code"
                        : `We sent a 6-digit code to ${email}`}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {showGuestHostPrompt && step === "email" && (
                      <div
                        role="status"
                        data-testid="login-context-banner"
                        className="mb-4 rounded-xl border border-primary/40 bg-primary/10 px-3.5 py-3 text-sm text-foreground leading-relaxed"
                      >
                        {isSoloLimitReached
                          ? "You've already played your free guest solo round! Sign in with your email to keep playing and host unlimited party rooms."
                          : isCreatingRoom
                            ? "Hosting takes a free account. Sign in and your room opens right after."
                            : "Sign in with your email to host rooms and access your dashboard."}
                      </div>
                    )}
                    {step === "email" ? (
                      <form onSubmit={handleSendCode} className="space-y-4">
                        <div className="relative">
                          <div className="pointer-events-none absolute left-3 top-1/2 h-6 w-6 -translate-y-1/2 rounded-md bg-primary/10 flex items-center justify-center">
                            <Mail className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                          </div>
                          <Input
                            type="email"
                            placeholder="Enter your email"
                            aria-label="Email address"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            className="pl-12"
                            required
                            disabled={loading}
                            autoFocus
                          />
                        </div>

                        {error && (
                          <p role="alert" className="text-sm text-destructive">
                            {error}
                          </p>
                        )}

                        <Button type="submit" size="lg" className="w-full" disabled={loading}>
                          {loading ? "Sending..." : "Send Code"}
                        </Button>
                      </form>
                    ) : (
                      <form onSubmit={handleVerifyCode} className="space-y-4">
                        <div className="relative">
                          <div className="pointer-events-none absolute left-3 top-1/2 h-6 w-6 -translate-y-1/2 rounded-md bg-primary/10 flex items-center justify-center">
                            <KeyRound className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                          </div>
                          <Input
                            type="text"
                            placeholder="6-digit code"
                            aria-label="6-digit verification code"
                            value={code}
                            onChange={(e) =>
                              setCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                            }
                            className="pl-12 pr-12 text-center font-mono text-2xl tracking-widest md:text-2xl placeholder:font-sans placeholder:text-base placeholder:tracking-normal"
                            maxLength={6}
                            pattern="[0-9]{6}"
                            required
                            disabled={loading}
                            autoFocus
                          />
                        </div>

                        {error && (
                          <p role="alert" className="text-sm text-destructive">
                            {error}
                          </p>
                        )}

                        <Button
                          type="submit"
                          size="lg"
                          className="w-full"
                          disabled={loading || code.length !== 6}
                        >
                          {loading ? "Verifying..." : "Sign In"}
                        </Button>

                        <Button
                          type="button"
                          variant="ghost"
                          className="w-full"
                          onClick={handleBack}
                          disabled={loading}
                        >
                          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                          Use Different Email
                        </Button>

                        <p className="text-center text-sm text-muted-foreground">
                          Didn&apos;t receive the code?{" "}
                          <button
                            type="button"
                            onClick={async () => {
                              const syntheticEvent = {
                                preventDefault: () => {},
                                currentTarget: null,
                              } as React.FormEvent;
                              await handleSendCode(syntheticEvent);
                            }}
                            className="underline hover:text-primary"
                            disabled={loading}
                          >
                            Resend
                          </button>
                        </p>
                      </form>
                    )}
                  </CardContent>
                </Card>

                <p className="font-sans text-balance text-center text-sm leading-relaxed text-muted-foreground [&_a]:underline [&_a]:underline-offset-4 [&_a]:hover:text-primary">
                  By signing in, you agree to our{" "}
                  <Link to="/terms">Terms of Service</Link> and{" "}
                  <Link to="/terms">Privacy Policy</Link>. New accounts are
                  created automatically.
                </p>
              </motion.div>
            </section>
          </div>
        </main>
      </div>
    </>
  );
};

export default Login;
