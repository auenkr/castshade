export function Logo() {
  return (
    <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
      {Array.from({ length: 12 }, (_, i) => (
        <path
          key={i}
          d="M16 1L19 11L16 12Z"
          fill="var(--color-primary)"
          transform={`rotate(${i * 30} 16 16)`}
        />
      ))}
    </svg>
  );
}
