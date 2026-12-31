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
import { ChevronDown, Moon, Sun, Monitor, LogOut } from "lucide-react";
import { cn } from "@/lib/utils";

const NAV_LINKS = [
  { to: "/events", label: "Event Kits" },
  { to: "/teams", label: "For Teams" },
];

const Header = () => {
  const { theme = "system", setTheme } = useTheme();
  const { user, isAuthenticated } = useAuth();
  const { signOut } = useAuthActions();
  const location = useLocation();
  return (
    <header className="safe-top sticky top-0 z-50 w-full overflow-x-clip border-b border-border bg-background/80 backdrop-blur-md">
      <div className="container mx-auto flex h-14 items-center justify-between gap-2 px-4">
        <Link
          to="/"
          className="inline-flex min-h-11 shrink-0 items-center rounded-lg text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          aria-label="Prompty home"
        >
          <PromptyWordmark className="h-3.5 sm:h-[1.05rem]" />
        </Link>

        <nav
          className="flex items-center gap-1 sm:gap-2 shrink-0"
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
                  "hidden sm:inline-flex",
                  isCurrent
                    ? "bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary"
                    : "text-muted-foreground"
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
              <Button variant="outline" size="sm" className="min-h-11 pe-2.5 sm:min-h-9">
                Account
                <ChevronDown aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="z-[100] min-w-48">
              <div className="sm:hidden">
                <DropdownMenuLabel>Explore</DropdownMenuLabel>
                {NAV_LINKS.map(({ to, label }) => (
                  <DropdownMenuItem key={to} asChild>
                    <Link to={to}>{label}</Link>
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
              </div>
              {isAuthenticated ? (
                <>
                  <DropdownMenuLabel>
                    {user?.displayName || user?.username || "User"}
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {user?.isAnonymous ? (
                    <DropdownMenuItem asChild>
                      <Link to="/login" state={{ guestHostPrompt: true }}>
                        Sign in to Host
                      </Link>
                    </DropdownMenuItem>
                  ) : (
                    <DropdownMenuItem asChild>
                      <Link to="/app/dashboard">Dashboard</Link>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => signOut()}>
                    <LogOut className="mr-2 h-4 w-4" /> Sign Out
                  </DropdownMenuItem>
                </>
              ) : (
                <>
                  <DropdownMenuItem asChild>
                    <Link to="/login" aria-label="Log in to Prompty">
                      Log in
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link to="/signup" aria-label="Sign up for Prompty">
                      Sign up
                    </Link>
                  </DropdownMenuItem>
                </>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Theme</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={theme} onValueChange={setTheme}>
                <DropdownMenuRadioItem value="light">
                  <Sun className="mr-2 h-4 w-4" /> Light
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="dark">
                  <Moon className="mr-2 h-4 w-4" /> Dark
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="system">
                  <Monitor className="mr-2 h-4 w-4" /> System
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
