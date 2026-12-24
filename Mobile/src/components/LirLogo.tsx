export function LirLogo({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="lirRibbonA" x1="7" y1="6" x2="26" y2="29" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#86efac" />
          <stop offset="50%" stopColor="#22c55e" />
          <stop offset="100%" stopColor="#15803d" />
        </linearGradient>
        <linearGradient id="lirRibbonB" x1="15" y1="10" x2="29" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#a7f3d0" />
          <stop offset="100%" stopColor="#16a34a" />
        </linearGradient>
      </defs>
      <path
        d="M10 9.5C10 7.84315 11.3431 6.5 13 6.5C14.6569 6.5 16 7.84315 16 9.5V22.5H25C26.6569 22.5 28 23.8431 28 25.5C28 27.1569 26.6569 28.5 25 28.5H13C11.3431 28.5 10 27.1569 10 25.5V9.5Z"
        fill="url(#lirRibbonA)"
      />
      <path
        d="M18.5 10.5C22.0899 10.5 25 13.4101 25 17C25 18.1046 24.1046 19 23 19C21.8954 19 21 18.1046 21 17C21 15.6193 19.8807 14.5 18.5 14.5C17.3954 14.5 16.5 13.6046 16.5 12.5C16.5 11.3954 17.3954 10.5 18.5 10.5Z"
        fill="url(#lirRibbonB)"
      />
    </svg>
  );
}
