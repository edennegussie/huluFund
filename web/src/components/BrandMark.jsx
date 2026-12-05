export default function BrandMark({ className = '', size }) {
  const style = size
    ? { width: size, height: size }
    : undefined;

  return (
    <img
      src="/logo.svg"
      alt=""
      className={`brand-mark${className ? ` ${className}` : ''}`}
      style={style}
      width={size || 28}
      height={size || 28}
      decoding="async"
      aria-hidden
    />
  );
}
