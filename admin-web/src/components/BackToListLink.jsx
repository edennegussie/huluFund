import { Link } from 'react-router-dom';

function BackIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M19 12H5" />
      <path d="M12 19l-7-7 7-7" />
    </svg>
  );
}

export default function BackToListLink({ to }) {
  return (
    <Link to={to} className="back-to-list-link">
      <BackIcon />
      <span>Back to list</span>
    </Link>
  );
}
