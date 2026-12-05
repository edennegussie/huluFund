/** Simple line icons for donate category badges */
export default function CategoryIcon({ slug, className = '' }) {
  const common = {
    className,
    width: 36,
    height: 36,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  };

  switch (slug) {
    case 'medical':
      return (
        <svg {...common}>
          <path d="M12 21s-7-4.35-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 11c0 5.65-7 10-7 10z" />
          <path d="M8.5 11.5h7M12 8v7" />
        </svg>
      );
    case 'memorial':
      return (
        <svg {...common}>
          <path d="M12 21v-8" />
          <path d="M9 13c0-2 1.5-3.5 3-4.5 1.5 1 3 2.5 3 4.5" />
          <path d="M10 8.5c.8-1.2 1.5-2.5 2-4 .5 1.5 1.2 2.8 2 4" />
          <path d="M8 21h8" />
        </svg>
      );
    case 'emergency':
      return (
        <svg {...common}>
          <path d="M12 3v3M8 5l1.5 2.5M16 5l-1.5 2.5" />
          <path d="M7 14c0-3 2.2-5.5 5-5.5s5 2.5 5 5.5" />
          <path d="M5 18c1.5-2 3.5-3 7-3s5.5 1 7 3" />
          <path d="M4 21h16" />
        </svg>
      );
    case 'education':
      return (
        <svg {...common}>
          <path d="M3 9.5 12 5l9 4.5-9 4.5L3 9.5z" />
          <path d="M7 12.5v4c0 .8 2.2 2 5 2s5-1.2 5-2v-4" />
          <path d="M21 10v6" />
        </svg>
      );
    case 'animals':
      return (
        <svg {...common}>
          <circle cx="8" cy="8" r="1.4" />
          <circle cx="16" cy="8" r="1.4" />
          <circle cx="5.5" cy="12" r="1.2" />
          <circle cx="18.5" cy="12" r="1.2" />
          <ellipse cx="12" cy="16" rx="3.2" ry="2.6" />
        </svg>
      );
    case 'business':
      return (
        <svg {...common}>
          <path d="M4 20V9h16v11" />
          <path d="M2 20h20" />
          <path d="M9 9V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V9" />
          <path d="M10 13h4v7h-4z" />
        </svg>
      );
    case 'community':
      return (
        <svg {...common}>
          <circle cx="9" cy="8" r="2.2" />
          <circle cx="16" cy="9" r="1.8" />
          <path d="M4.5 18c.6-2.5 2.6-4 4.5-4s3.9 1.5 4.5 4" />
          <path d="M13.5 18c.4-1.8 1.7-3 3.2-3 1.4 0 2.5.9 3.1 2.4" />
        </svg>
      );
    case 'creative':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8" />
          <circle cx="9" cy="10" r="1.4" fill="currentColor" stroke="none" />
          <circle cx="14.5" cy="9" r="1.4" fill="currentColor" stroke="none" />
          <circle cx="15.5" cy="13.5" r="1.4" fill="currentColor" stroke="none" />
          <circle cx="10.5" cy="15" r="1.4" fill="currentColor" stroke="none" />
          <path d="M12 12v7" />
        </svg>
      );
    case 'family':
      return (
        <svg {...common}>
          <circle cx="8" cy="8" r="2" />
          <circle cx="16" cy="8" r="2" />
          <circle cx="12" cy="11" r="1.6" />
          <path d="M4.5 19c.7-2.6 2.5-4 3.5-4s2.8 1.4 3.5 4" />
          <path d="M12.5 19c.5-1.8 1.8-3 3.5-3s3 1.2 3.5 3" />
        </svg>
      );
    case 'church':
      return (
        <svg {...common}>
          <path d="M12 3v4" />
          <path d="M10 5h4" />
          <path d="M6 10h12v11H6z" />
          <path d="M10 21v-5h4v5" />
          <path d="M9 10V8l3-2 3 2v2" />
        </svg>
      );
    case 'mosque':
      return (
        <svg {...common}>
          <path d="M12 4c2.2 1.4 3.5 3.2 3.5 5.2 0 1.4-.6 2.5-1.5 3.3" />
          <path d="M12 4c-2.2 1.4-3.5 3.2-3.5 5.2 0 1.4.6 2.5 1.5 3.3" />
          <path d="M5 21V13.5c0-1.2.8-2.2 1.8-2.5L12 9.5l5.2 1.5c1 .3 1.8 1.3 1.8 2.5V21" />
          <path d="M9 21v-4h6v4" />
          <path d="M4 21h16" />
        </svg>
      );
    case 'non-profit':
      return (
        <svg {...common}>
          <path d="M8.5 11.5c-1.8-1.8-1.8-4.5 0-6.2a4.2 4.2 0 0 1 6 0c.4.4.7.9.9 1.4" />
          <path d="M15.5 11.5c1.8-1.8 1.8-4.5 0-6.2a4.2 4.2 0 0 0-6 0c-.2.2-.4.4-.5.6" />
          <path d="M7 14.5h4.2l1.3 1.5 1.3-1.5H18" />
          <path d="M6 18.5h12" />
          <path d="M8 14.5v4M16 14.5v4" />
        </svg>
      );
    case 'other':
    default:
      return (
        <svg {...common}>
          <path d="M12 3l1.2 3.8L17 8l-3.8 1.2L12 13l-1.2-3.8L7 8l3.8-1.2L12 3z" />
          <path d="M18 13l.7 2.2L21 16l-2.3.7L18 19l-.7-2.3L15 16l2.3-.8L18 13z" />
        </svg>
      );
  }
}
