import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { PromptyWordmark } from "@/components/brand/PromptyWordmark";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useTheme } from "next-themes";
import { useAuth } from "@/hooks/useAuth";
import { useAuthActions } from "@convex-dev/auth/react";
import { ChevronDown, Menu } from "lucide-react";
import { cn } from "@/lib/utils";

const NAV_LINKS = [
  { to: "/events", label: "Parties" },
  { to: "/teams", label: "Work" },
] as const;

const INK_ON_HERO = {
  text: "text-ink",
  outline: "focus-visible:outline-ink",
  control: "text-ink hover:bg-ink/10 hover:text-ink focus-visible:outline-ink",
};

const PAPER_ON_HERO = {
  text: "text-paper",
  outline: "focus-visible:outline-paper",
  control: "text-paper hover:bg-paper/10 hover:text-paper focus-visible:outline-paper",
};

const HERO_TONES: Partial<Record<string, typeof INK_ON_HERO>> = {
  "/": INK_ON_HERO,
  "/events": INK_ON_HERO,
  "/teams": PAPER_ON_HERO,
};

function useIsAtPageTop() {
  const [isAtTop, setIsAtTop] = useState(() => window.scrollY < 8);

  useEffect(() => {
    const update = () => setIsAtTop(window.scrollY < 8);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  return isAtTop;
}

const ThemeMenuItems = () => {
  const { theme = "system", setTheme } = useTheme();

  return (
    <>
      <DropdownMenuLabel>Theme</DropdownMenuLabel>
      <DropdownMenuRadioGroup value={theme} onValueChange={setTheme}>
        <DropdownMenuRadioItem value="light">Light</DropdownMenuRadioItem>
        <DropdownMenuRadioItem value="dark">Dark</DropdownMenuRadioItem>
        <DropdownMenuRadioItem value="system">System</DropdownMenuRadioItem>
      </DropdownMenuRadioGroup>
    </>
  );
};

const AccountMenuItems = ({ isSignedInHost }: { isSignedInHost: boolean }) => {
  const { signOut } = useAuthActions();

  return (
    <>
      <DropdownMenuItem asChild>
        {isSignedInHost ? (
          <Link to="/app/dashboard">Dashboard</Link>
        ) : (
          <Link to="/login" state={{ guestHostPrompt: true }}>
            Sign in to Host
          </Link>
        )}
      </DropdownMenuItem>
      <DropdownMenuItem onClick={() => void signOut()}>Sign Out</DropdownMenuItem>
    </>
  );
};

const Header = () => {
  const { user, isAuthenticated } = useAuth();
  const { pathname } = useLocation();
  const isAtTop = useIsAtPageTop();

  const heroTone = isAtTop ? HERO_TONES[pathname] : undefined;
  const isSignedInHost = Boolean(isAuthenticated && user && !user.isAnonymous);
  const accountLabel = user?.displayName || user?.username || "Account";

  return (
    <header
      className={cn(
        "safe-top sticky top-0 z-50 w-full overflow-x-clip border-b transition-[background-color,border-color] duration-150 ease-out",
        heroTone
          ? cn("border-transparent", heroTone.text)
          : "border-border/80 bg-background/85 backdrop-blur-md"
      )}
    >
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
        <Link
          to="/"
          className={cn(
            "inline-flex min-h-11 shrink-0 items-center rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2",
            heroTone
              ? cn(heroTone.text, heroTone.outline)
              : "text-primary focus-visible:outline-ring"
          )}
          aria-label="Prompty home"
        >
          <PromptyWordmark className="h-[14px] sm:h-[21px]" />
        </Link>

        <nav className="flex shrink-0 items-center gap-6" aria-label="Primary navigation">
          {NAV_LINKS.map(({ to, label }) => (
            <Link
              key={to}
              to={to}
              aria-current={pathname === to ? "page" : undefined}
              className={cn(
                "hidden min-h-11 items-center rounded-sm text-[15px] font-medium underline-offset-[6px] hover:underline focus-visible:outline focus-visible:outline-2 aria-[current=page]:underline sm:inline-flex",
                heroTone ? heroTone.outline : "focus-visible:outline-ring"
              )}
            >
              {label}
            </Link>
          ))}

          {isAuthenticated ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className={cn(
                    "-mx-3 hidden max-w-[180px] font-sans text-[15px] font-medium sm:inline-flex",
                    heroTone?.control
                  )}
                >
                  <span className="truncate">{accountLabel}</span>
                  <ChevronDown aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="z-[100] min-w-48">
                <DropdownMenuLabel className="truncate">{accountLabel}</DropdownMenuLabel>
                <AccountMenuItems isSignedInHost={isSignedInHost} />
                <DropdownMenuSeparator />
                <ThemeMenuItems />
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Button
              asChild
              variant="ghost"
              size="sm"
              className={cn(
                "-mx-3 hidden font-sans text-[15px] font-medium sm:inline-flex",
                heroTone?.control
              )}
            >
              <Link to="/login">Log in</Link>
            </Button>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className={cn("-mr-3 sm:hidden", heroTone?.control)}
                aria-label="Open navigation menu"
                data-testid="mobile-menu-trigger"
              >
                <Menu className="size-5" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="z-[100] min-w-52 sm:hidden">
              {NAV_LINKS.map(({ to, label }) => (
                <DropdownMenuItem key={to} asChild>
                  <Link
                    to={to}
                    aria-current={pathname === to ? "page" : undefined}
                    className="aria-[current=page]:font-semibold aria-[current=page]:text-primary"
                  >
                    {label}
                  </Link>
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              {isAuthenticated ? (
                <>
                  <DropdownMenuLabel className="truncate">{accountLabel}</DropdownMenuLabel>
                  <AccountMenuItems isSignedInHost={isSignedInHost} />
                </>
              ) : (
                <DropdownMenuItem asChild>
                  <Link to="/login">Log in</Link>
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <ThemeMenuItems />
            </DropdownMenuContent>
          </DropdownMenu>
        </nav>
      </div>
    </header>
  );
};

export default Header;
