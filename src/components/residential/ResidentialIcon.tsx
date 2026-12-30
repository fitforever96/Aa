/** The house of the Residential tab, drawn like the other icons of the menu. */
export function ResidentialIcon({ size = 18, className, strokeWidth = 2 }: { size?: number | string; className?: string; strokeWidth?: number | string }) {
  return (
    <svg aria-hidden="true" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" className={className}>
      <path d="m2 10 10-8 10 8M4 9v12h16V9M9 21v-7h6v7" />
    </svg>
  );
}
