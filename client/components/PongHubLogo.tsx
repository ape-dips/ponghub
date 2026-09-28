type PongHubLogoProps = {
  width: number;
  height: number;
  className?: string;
};

/** Theme-aware logo — the colors follow --primary / --primary-foreground. */
export default function PongHubLogo({ width, height, className }: PongHubLogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      // Props are px at the default 16px root; rem lets the logo follow the big-screen scaling in globals.css
      style={{ width: `${width / 16}rem`, height: `${height / 16}rem` }}
      viewBox="0 0 320 120"
      role="img"
      aria-label="PongHub logo"
      className={className}
    >
      <rect width="320" height="120" rx="12" fill="var(--primary-foreground)" />
      <text
        x="32"
        y="72"
        fill="var(--primary)"
        fontFamily="'Helvetica Neue', Arial, sans-serif"
        fontSize="56"
        fontWeight="700"
        letterSpacing="-1"
      >
        Pong
      </text>
      <rect x="172" y="32" width="112" height="56" rx="10" fill="var(--primary)" />
      <text
        x="228"
        y="78"
        fill="var(--primary-foreground)"
        fontFamily="'Helvetica Neue', Arial, sans-serif"
        fontSize="56"
        fontWeight="700"
        letterSpacing="-1"
        textAnchor="middle"
      >
        hub
      </text>
    </svg>
  );
}
