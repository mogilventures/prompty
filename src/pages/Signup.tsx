import { useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { Helmet } from "react-helmet-async";

const Signup = () => {
  const navigate = useNavigate();
  const location = useLocation();

  const canonical =
    typeof window !== "undefined"
      ? `${window.location.origin}/signup`
      : "/signup";

  useEffect(() => {
    navigate("/login", { replace: true, state: location.state });
  }, [navigate, location.state]);

  return (
    <>
      <Helmet>
        <title>Sign Up | AI Image Party</title>
        <meta
          name="description"
          content="Create your AI Image Party account to start hosting and joining rooms. Secure sign-in with OTP email verification."
        />
        <link rel="canonical" href={canonical} />
      </Helmet>
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-muted-foreground">Redirecting to sign in...</p>
      </div>
    </>
  );
};

export default Signup;
