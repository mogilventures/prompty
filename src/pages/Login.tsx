import { useState } from "react";
import { Helmet } from "react-helmet-async";
import { useLocation, Link } from "react-router-dom";
import { Button } from "@/components/ui/8bit/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/8bit/card";
import { Input } from "@/components/ui/8bit/input";
import { useAuthActions } from "@convex-dev/auth/react";
import { useAuth } from "@/hooks/useAuth";
import { ArrowLeft, Mail, KeyRound, Gamepad2 } from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import { PixelDecoration } from "@/components/landing/PixelDecoration";
import { hasCreateRoomIntent } from "@/lib/postLogin";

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

  const locationState = location.state as { guestHostPrompt?: boolean } | null;
  const isCreatingRoom = hasCreateRoomIntent(location.state);
  const showGuestHostPrompt =
    Boolean(locationState?.guestHostPrompt) || user?.isAnonymous === true;
  const handleSendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append("email", email);
      await signIn("resend-otp", formData);
      setStep("code");
    } catch (err) {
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
    } catch (err) {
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
    hidden: reduceMotion ? {} : { opacity: 0, y: 20, scale: 0.95 },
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
      <main className="relative min-h-screen bg-gradient-to-b from-hero-start to-hero-end overflow-hidden">
        <PixelDecoration
          shape="star"
          size="md"
          color="primary"
          floatSpeed="slow"
          className="absolute top-20 left-[15%] opacity-60"
          delay={0.2}
        />
        <PixelDecoration
          shape="diamond"
          size="sm"
          color="accent"
          floatSpeed="medium"
          className="absolute top-40 right-[20%] opacity-50"
          delay={0.4}
        />
        <PixelDecoration
          shape="cross"
          size="sm"
          color="muted"
          floatSpeed="slow"
          className="absolute bottom-32 left-[10%] opacity-40"
          delay={0.6}
        />

        <div className="container mx-auto max-w-md px-4 py-16">
          <section aria-labelledby="login-title">
            <motion.div
              className="flex flex-col gap-6 font-display"
              initial="hidden"
              animate="visible"
              variants={cardVariants}
              transition={{ duration: 0.5, ease: [0.25, 0.46, 0.45, 0.94] }}
            >
              <Card className="relative">
                <div className="absolute top-0 left-0 w-1.5 h-1.5 bg-foreground/60 -translate-x-px -translate-y-px" aria-hidden="true" />
                <div className="absolute top-0 right-0 w-1.5 h-1.5 bg-foreground/60 translate-x-px -translate-y-px" aria-hidden="true" />
                <div className="absolute bottom-0 left-0 w-1.5 h-1.5 bg-foreground/60 -translate-x-px translate-y-px" aria-hidden="true" />
                <div className="absolute bottom-0 right-0 w-1.5 h-1.5 bg-foreground/60 translate-x-px translate-y-px" aria-hidden="true" />

                <CardHeader className="text-center">
                  <div className="mx-auto mb-4 w-16 h-16 bg-gradient-to-br from-primary/20 to-primary/40 rounded-full flex items-center justify-center">
                    <Gamepad2 className="w-8 h-8 text-primary" />
                  </div>
                  <CardTitle className="text-xl">Sign in or create account</CardTitle>
                  <CardDescription className="text-xs">
                    {step === "email"
                      ? "Enter your email to sign in or create a new account"
                      : `We sent a 6-digit code to ${email}`}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {showGuestHostPrompt && step === "email" && (
                    <div
                      role="status"
                      className="mb-4 rounded-none border-2 border-primary/40 bg-primary/10 px-3 py-2.5 text-xs text-foreground"
                    >
                      {isCreatingRoom
                        ? "Hosting takes a free account. Sign in and your room opens right after."
                        : "Sign in with your email to host rooms and access your dashboard."}
                    </div>
                  )}
                  {step === "email" ? (
                    <form onSubmit={handleSendCode} className="space-y-4">
                      <div className="relative">
                        <div className="absolute left-3 top-3 w-6 h-6 bg-primary/10 rounded flex items-center justify-center">
                          <Mail className="h-3.5 w-3.5 text-primary" />
                        </div>
                        <Input
                          type="email"
                          placeholder="Enter your email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          className="pl-12"
                          required
                          disabled={loading}
                          autoFocus
                        />
                      </div>

                      {error && (
                        <p className="text-sm text-destructive">{error}</p>
                      )}

                      <Button type="submit" className="w-full" disabled={loading}>
                        {loading ? "Sending..." : "Send Code"}
                      </Button>
                    </form>
                  ) : (
                    <form onSubmit={handleVerifyCode} className="space-y-4">
                      <div className="relative">
                        <div className="absolute left-3 top-3 w-6 h-6 bg-primary/10 rounded flex items-center justify-center">
                          <KeyRound className="h-3.5 w-3.5 text-primary" />
                        </div>
                        <Input
                          type="text"
                          placeholder="6-digits"
                          value={code}
                          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                          className="pl-12 text-center text-2xl tracking-widest placeholder:text-base placeholder:tracking-normal"
                          maxLength={6}
                          pattern="[0-9]{6}"
                          required
                          disabled={loading}
                          autoFocus
                        />
                      </div>

                      {error && (
                        <p className="text-sm text-destructive">{error}</p>
                      )}

                      <Button type="submit" className="w-full" disabled={loading || code.length !== 6}>
                        {loading ? "Verifying..." : "Sign In"}
                      </Button>

                      <Button
                        type="button"
                        variant="ghost"
                        className="w-full"
                        onClick={handleBack}
                        disabled={loading}
                      >
                        <ArrowLeft className="mr-2 h-4 w-4" />
                        Use Different Email
                      </Button>

                      <p className="text-center text-sm text-muted-foreground">
                        Didn't receive the code?{" "}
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
              <div className="text-balance text-center text-xs text-muted-foreground [&_a]:underline [&_a]:underline-offset-4 [&_a]:hover:text-primary">
                By signing in, you agree to our <Link to="/terms">Terms of Service</Link> and <Link to="/terms">Privacy Policy</Link>.
                New accounts will be created automatically.
              </div>
            </motion.div>
          </section>
        </div>
      </main>
    </>
  );
};

export default Login;
