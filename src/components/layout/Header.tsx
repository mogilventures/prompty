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
import {
  ChevronDown,
  LayoutDashboard,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Sun,
} from "lucide-react";
import { cn } from "@/lib/utils";

const NAV_LINKS = [
  { to: "/events", label: "Event Kits" },
  { to: "/teams", label: "For Teams" },
] as const;

const Header = () => {
  const { theme = "system", resolvedTheme, setTheme } = useTheme();
  const { user, isAuthenticated } = useAuth();
  const { signOut } = useAuthActions();
  const location = useLocation();

  const isSignedInHost = Boolean(isAuthenticated && user && !user.isAnonymous);
  const accountLabel = user?.displayName || user?.username || "Account";

  return (
    <header className="safe-top sticky top-0 z-50 w-full overflow-x-clip border-b border-border/80 bg-background/85 backdrop-blur-md">
      <div className="container mx-auto flex h-14 items-center justify-between gap-2 px-4">
        <Link
          to="/"
          className="inline-flex min-h-11 shrink-0 items-center rounded-lg text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          aria-label="Prompty home"
        >
          <PromptyWordmark className="h-3.5 sm:h-[1.05rem]" />
        </Link>

        <nav
          className="flex items-center gap-1.5 sm:gap-2 shrink-0"
          aria-label="Primary navigation"
        >
          {NAV_LINKS.map(({ to, label }) => {
            const isCurrent = location.pathname === to;
            return (
              <Button
                key={to}
                asChild
                variant="ghost"
                size="sm"
                className={cn(
                  "hidden sm:inline-flex font-sans font-medium",
                  isCurrent
                    ? "bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Link to={to} aria-current={isCurrent ? "page" : undefined}>
                  {label}
                </Link>
              </Button>
            );
          })}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="hidden sm:inline-flex h-9 w-9 text-muted-foreground hover:text-foreground"
                aria-label="Change theme"
              >
                {resolvedTheme === "dark" ? (
                  <Moon className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Sun className="h-4 w-4" aria-hidden="true" />
                )}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="z-[100] min-w-36">
              <DropdownMenuLabel>Theme</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={theme} onValueChange={setTheme}>
                <DropdownMenuRadioItem value="light">
                  <Sun className="mr-2 h-4 w-4" aria-hidden="true" />
                  Light
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="dark">
                  <Moon className="mr-2 h-4 w-4" aria-hidden="true" />
                  Dark
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="system">
                  <Monitor className="mr-2 h-4 w-4" aria-hidden="true" />
                  System
                </DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>

          {isAuthenticated ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="min-h-11 sm:min-h-9 max-w-[160px] pe-2.5"
                >
                  <span className="truncate">{accountLabel}</span>
                  <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="z-[100] min-w-48">
                <DropdownMenuLabel className="truncate">
                  {accountLabel}
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {isSignedInHost ? (
                  <DropdownMenuItem asChild>
                    <Link to="/app/dashboard">
                      <LayoutDashboard className="mr-2 h-4 w-4" aria-hidden="true" />
                      Dashboard
                    </Link>
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem asChild>
                    <Link to="/login" state={{ guestHostPrompt: true }}>
                      Sign in to Host
                    </Link>
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => void signOut()}>
                  <LogOut className="mr-2 h-4 w-4" aria-hidden="true" />
                  Sign Out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Button
              asChild
              variant="outline"
              size="sm"
              className="min-h-11 sm:min-h-9"
            >
              <Link to="/login" aria-label="Log in to Prompty">
                Log in
              </Link>
            </Button>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="sm:hidden h-11 w-11 text-foreground"
                aria-label="Open navigation menu"
                data-testid="mobile-menu-trigger"
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="z-[100] min-w-52 sm:hidden">
              <DropdownMenuLabel>Explore</DropdownMenuLabel>
              {NAV_LINKS.map(({ to, label }) => {
                const isCurrent = location.pathname === to;
                return (
                  <DropdownMenuItem key={to} asChild>
                    <Link
                      to={to}
                      aria-current={isCurrent ? "page" : undefined}
                      className={cn(
                        "min-h-10",
                        isCurrent && "font-semibold text-primary"
                      )}
                    >
                      {label}
                    </Link>
                  </DropdownMenuItem>
                );
              })}
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Theme</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={theme} onValueChange={setTheme}>
                <DropdownMenuRadioItem value="light" className="min-h-10">
                  <Sun className="mr-2 h-4 w-4" aria-hidden="true" />
                  Light
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="dark" className="min-h-10">
                  <Moon className="mr-2 h-4 w-4" aria-hidden="true" />
                  Dark
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="system" className="min-h-10">
                  <Monitor className="mr-2 h-4 w-4" aria-hidden="true" />
                  System
                </DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </nav>
      </div>
    </header>
  );
};

export default Header;
