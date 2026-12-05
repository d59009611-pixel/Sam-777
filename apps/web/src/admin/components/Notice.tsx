export function Notice({ error, ok }: { error?: string | null; ok?: string | null }) {
  if (error) return <p className="adm-alert adm-alert--error" role="alert">{error}</p>;
  if (ok) return <p className="adm-alert adm-alert--ok" role="status">{ok}</p>;
  return null;
}
