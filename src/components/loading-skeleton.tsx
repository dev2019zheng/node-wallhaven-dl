export function LoadingSkeleton({ label, grid = false }: { label: string; grid?: boolean }) {
  return (
    <div aria-busy="true" className="space-y-3 text-muted-foreground" role="status">
      <span>{label}</span>
      <div aria-hidden="true" className={grid ? "wh-grid" : "space-y-3"}>
        {Array.from({ length: grid ? 8 : 3 }, (_, i) => (
          <div key={i} className={grid ? "wh-skeleton wh-tile" : "wh-skeleton h-16 rounded-lg"} />
        ))}
      </div>
    </div>
  );
}
