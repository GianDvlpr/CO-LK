export function AiModelRating({ rating, compact = false }: { rating: number; compact?: boolean }) {
  const normalized = Math.max(1, Math.min(5, Math.round(rating)));
  return <span className={`ai-model-rating${compact ? " ai-model-rating-compact" : ""}`} title={`Capacidad estimada: ${normalized} de 5`} aria-label={`Capacidad estimada: ${normalized} de 5 estrellas`}>
    <span aria-hidden>{"★".repeat(normalized)}{"☆".repeat(5 - normalized)}</span>
  </span>;
}
