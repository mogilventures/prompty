import { Link } from "react-router-dom";
import { useTheme } from "next-themes";
import { PromptyWordmark } from "@/components/brand/PromptyWordmark";

const THEMES = ["light", "dark", "system"] as const;

const LINK_CLASS =
  "inline-flex min-h-11 items-center rounded-sm underline-offset-4 hover:text-foreground hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring";

export const SimpleFooter = () => {
  const { theme = "system", setTheme } = useTheme();

  return (
    <footer className="border-t border-border">
      <div className="mx-auto grid max-w-6xl gap-x-12 gap-y-6 px-5 py-10 text-sm text-muted-foreground sm:px-8 md:grid-cols-2 md:items-center">
        <Link
          to="/"
          aria-label="Prompty home"
          className="inline-flex min-h-11 items-center justify-self-start rounded-sm text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <PromptyWordmark className="h-[21px]" />
        </Link>

        <nav
          aria-label="Footer navigation"
          className="flex flex-wrap gap-x-6 md:justify-end"
        >
          <Link to="/events" className={LINK_CLASS}>Parties</Link>
          <Link to="/teams" className={LINK_CLASS}>Work</Link>
          <Link to="/terms" className={LINK_CLASS}>Terms</Link>
          <Link to="/terms#privacy" className={LINK_CLASS}>Privacy</Link>
          <a href="mailto:hello@prompty.games" className={LINK_CLASS}>Contact</a>
        </nav>

        <p>© {new Date().getFullYear()} Mogil Ventures, LLC</p>

        <fieldset className="flex gap-x-5 md:justify-end">
          <legend className="sr-only">Theme</legend>
          {THEMES.map((option) => (
            <label
              key={option}
              className="inline-flex min-h-11 cursor-pointer items-center rounded-sm capitalize underline-offset-4 hover:text-foreground has-[:checked]:text-foreground has-[:checked]:underline has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring"
            >
              <input
                type="radio"
                name="footer-theme"
                value={option}
                checked={theme === option}
                onChange={() => setTheme(option)}
                className="sr-only"
              />
              {option}
            </label>
          ))}
        </fieldset>
      </div>
    </footer>
  );
};

export default SimpleFooter;
