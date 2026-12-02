interface OrgLogoProps {
  className?: string;
  onClick?: () => void;
}

export function OrgLogo({ className = 'h-12 w-auto', onClick }: OrgLogoProps) {
  const img = (
    <img
      src="/Sevavardhini_Logo.svg"
      alt="Sevavardhini logo"
      className={`object-contain w-auto select-none ${className}`}
      draggable={false}
    />
  );

  if (!onClick) return img;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Go to Dashboard"
      title="Go to Dashboard"
      className="cursor-pointer rounded-xl transition-transform hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-saffron focus-visible:ring-offset-2"
    >
      {img}
    </button>
  );
}
