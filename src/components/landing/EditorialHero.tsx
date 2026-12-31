import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface EditorialHeroProps {
  stem: string;
  ending: string;
  endingClassName: string;
  ground: string;
  className: string;
  print: ReactNode;
  children: ReactNode;
}

export const EditorialHero = ({
  stem,
  ending,
  endingClassName,
  ground,
  className,
  print,
  children,
}: EditorialHeroProps) => (
  <section
    data-testid="hero"
    style={{ backgroundColor: ground }}
    className={cn(
      "relative -mt-[calc(3.5rem+1px+env(safe-area-inset-top))] overflow-x-clip pt-[calc(3.5rem+env(safe-area-inset-top))]",
      className
    )}
  >
    <div className="mx-auto grid max-w-6xl grid-cols-1 gap-x-12 px-5 pb-12 pt-6 sm:px-8 md:grid-cols-[minmax(0,56fr)_minmax(0,44fr)] md:grid-rows-[auto_1fr] md:pb-20 md:pt-14 lg:gap-x-16">
      <h1 className="font-editorial text-[clamp(2.35rem,6vw,5.25rem)] font-extrabold leading-[0.98] tracking-[-0.03em]">
        {stem}{" "}
        <span
          aria-live="polite"
          data-testid="hero-ending"
          className={cn("mt-[0.1em] block md:-mr-8", endingClassName)}
        >
          {ending}
        </span>
      </h1>

      <div className="mx-auto mb-11 mt-7 w-[70%] max-w-[22rem] md:col-start-2 md:row-span-2 md:row-start-1 md:mx-0 md:my-0 md:w-full md:max-w-none md:self-center">
        {print}
      </div>

      <div className="md:mt-7">{children}</div>
    </div>
  </section>
);

export default EditorialHero;
