interface NumberedListProps {
  items: ReadonlyArray<{ readonly lead: string; readonly detail?: string }>;
}

export const NumberedList = ({ items }: NumberedListProps) => (
  <ol className="divide-y divide-border">
    {items.map(({ lead, detail }, index) => (
      <li
        key={lead}
        className="grid grid-cols-[2.5rem_1fr] items-baseline gap-x-4 py-6 first:pt-0 last:pb-0 sm:grid-cols-[4rem_1fr]"
      >
        <span aria-hidden="true" className="font-mono text-sm text-muted-foreground">
          {String(index + 1).padStart(2, "0")}
        </span>
        <p className="text-pretty text-xl font-medium leading-snug md:text-2xl">
          {lead}
          {detail && <span className="text-muted-foreground"> {detail}</span>}
        </p>
      </li>
    ))}
  </ol>
);

export default NumberedList;
