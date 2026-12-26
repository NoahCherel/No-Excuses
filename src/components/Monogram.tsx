/** Monogramme : un N suivi d'un point carré. `tile` : sombre sur bleu (icône) ; sinon bleu sur sombre (lancement). */
export function Monogram({ size = 36, tile = true, label }: { size?: number; tile?: boolean; label?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className="flex-none"
    >
      {tile && <rect width="100" height="100" rx="22" className="fill-accent" />}
      <path d="M20 78V22h16l22 31V22h14v56H57L34 46v32z" className={tile ? "fill-sur-accent" : "fill-accent"} />
      <rect x="76" y="64" width="14" height="14" className={tile ? "fill-sur-accent" : "fill-accent"} />
    </svg>
  );
}
