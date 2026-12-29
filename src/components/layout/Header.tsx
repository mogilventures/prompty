import { Link, useLocation } from "react-router-dom";
import {
  Menubar,
  MenubarContent,
  MenubarItem,
  MenubarMenu,
  MenubarSeparator,
  MenubarTrigger,
  MenubarLabel,
  MenubarRadioGroup,
  MenubarRadioItem,
} from "@/components/ui/8bit/menubar";
import { useTheme } from "next-themes";
import { useAuth } from "@/hooks/useAuth";
import { useAuthActions } from "@convex-dev/auth/react";
import { Moon, Sun, Monitor, LogOut } from "lucide-react";
import { cn } from "@/lib/utils";

const Header = () => {
  const { theme = "system", setTheme } = useTheme();
  const { user, isAuthenticated } = useAuth();
  const { signOut } = useAuthActions();
  const location = useLocation();
  return (
    <header className="sticky top-0 z-50 w-full overflow-x-clip border-b border-border bg-background/60 backdrop-blur-md">
      <div className="container mx-auto flex h-14 items-center justify-between gap-2 px-4">
        <Link
          to="/"
          className="inline-flex items-center gap-2 shrink-0 min-w-0"
          aria-label="Prompty home"
        >
          <span className="font-display text-sm sm:text-base md:text-lg truncate">
            Prompty
          </span>
        </Link>

        <nav
          className="flex items-center gap-2 sm:gap-4 shrink-0"
          aria-label="Primary navigation"
        >
          <Link
            to="/events"
            className={cn(
              "hidden sm:inline-flex whitespace-nowrap text-sm font-mono px-2 py-1 border border-transparent transition-[color,border-color,background-color] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
              location.pathname === "/events"
                ? "text-primary border-primary/50 bg-primary/10"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            Event Kits
          </Link>
          <Link
            to="/teams"
            className={cn(
              "hidden sm:inline-flex whitespace-nowrap text-sm font-mono px-2 py-1 border border-transparent transition-[color,border-color,background-color] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
              location.pathname === "/teams"
                ? "text-primary border-primary/50 bg-primary/10"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            For Teams
          </Link>
          <Menubar className="w-fit mr-1.5">
            <MenubarMenu>
              <MenubarTrigger className="px-2.5 sm:px-3 text-xs sm:text-sm">
                Account
              </MenubarTrigger>
              <MenubarContent align="end" className="z-[100] bg-popover">
                <div className="sm:hidden">
                  <MenubarLabel>Explore</MenubarLabel>
                  <MenubarItem asChild>
                    <Link to="/events">Event Kits</Link>
                  </MenubarItem>
                  <MenubarItem asChild>
                    <Link to="/teams">For Teams</Link>
                  </MenubarItem>
                  <MenubarSeparator />
                </div>
                {isAuthenticated ? (
                  <>
                    <MenubarLabel>
                      {user?.displayName || user?.username || "User"}
                    </MenubarLabel>
                    <MenubarSeparator />
                    {user?.isAnonymous ? (
                      <MenubarItem asChild>
                        <Link to="/login" state={{ guestHostPrompt: true }}>
                          Sign in to Host
                        </Link>
                      </MenubarItem>
                    ) : (
                      <MenubarItem asChild>
                        <Link to="/app/dashboard">Dashboard</Link>
                      </MenubarItem>
                    )}
                    <MenubarSeparator />
                    <MenubarItem onClick={() => signOut()}>
                      <LogOut className="mr-2 h-4 w-4" /> Sign Out
                    </MenubarItem>
                  </>
                ) : (
                  <>
                    <MenubarItem asChild>
                      <Link to="/login" aria-label="Log in to Prompty">
                        Log in
                      </Link>
                    </MenubarItem>
                    <MenubarSeparator />
                    <MenubarItem asChild>
                      <Link to="/signup" aria-label="Sign up for Prompty">
                        Sign up
                      </Link>
                    </MenubarItem>
                  </>
                )}
                <MenubarSeparator />
                <MenubarLabel>Theme</MenubarLabel>
                <MenubarRadioGroup
                  value={theme ?? "system"}
                  onValueChange={(v: string) => setTheme(v)}
                >
                  <MenubarRadioItem value="light">
                    <Sun className="mr-2 h-4 w-4" /> Light
                  </MenubarRadioItem>
                  <MenubarRadioItem value="dark">
                    <Moon className="mr-2 h-4 w-4" /> Dark
                  </MenubarRadioItem>
                  <MenubarRadioItem value="system">
                    <Monitor className="mr-2 h-4 w-4" /> System
                  </MenubarRadioItem>
                </MenubarRadioGroup>
              </MenubarContent>
            </MenubarMenu>
          </Menubar>
        </nav>
      </div>
    </header>
  );
};

export default Header;
