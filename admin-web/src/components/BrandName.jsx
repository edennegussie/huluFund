export default function BrandName({ className = '' }) {
  return (
    <span className={`brand-word${className ? ` ${className}` : ''}`}>
      <span className="brand-hulu">hulu</span>
      <span className="brand-fund">Fund</span>
    </span>
  );
}
